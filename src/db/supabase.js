import { createClient } from '@supabase/supabase-js';
import { extractChequera } from '../utils/chequeras';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Convert Base64 data URI to Blob
const base64ToBlob = (base64Str) => {
  try {
    const parts = base64Str.split(';base64,');
    const contentType = parts[0].split(':')[1];
    const raw = window.atob(parts[1]);
    const rawLength = raw.length;
    const uInt8Array = new Uint8Array(rawLength);
    for (let i = 0; i < rawLength; ++i) {
      uInt8Array[i] = raw.charCodeAt(i);
    }
    return new Blob([uInt8Array], { type: contentType });
  } catch (err) {
    console.error('Error parsing base64 string:', err);
    return null;
  }
};

// Avoid repeated Storage round-trips if the optional 'habitech-media' bucket is not created yet
let storageBucketUnavailable = false;

// Upload helper to upload image/video/doc base64 to Supabase Storage.
// Falls back to returning the base64 string on failure (e.g. if bucket doesn't exist).
export const uploadFileToStorage = async (path, base64Str) => {
  if (!base64Str || !base64Str.startsWith('data:') || storageBucketUnavailable) {
    return base64Str; // Already a URL, not a base64 string, or bucket unavailable
  }

  if (window.setGlobalLoading) window.setGlobalLoading(true);
  try {
    const blob = base64ToBlob(base64Str);
    if (!blob) return base64Str;
    
    const contentType = blob.type;
    // Generate a unique file name
    const ext = contentType.split('/')[1] || 'bin';
    const filename = `${new Date().getTime()}_${Math.random().toString(36).substring(2, 9)}.${ext}`;
    const fullPath = `${path}/${filename}`;

    const { data, error } = await supabase.storage
      .from('habitech-media')
      .upload(fullPath, blob, {
        contentType,
        cacheControl: '3600',
        upsert: true
      });

    if (error) {
      const msg = String(error.message || '').toLowerCase();
      if (msg.includes('bucket not found') || error.statusCode === '404' || error.status === 404) {
        storageBucketUnavailable = true;
      }
      console.warn('Storage upload warning (create a public bucket "habitech-media" in Supabase Storage dashboard to activate):', error);
      return base64Str; // Graceful fallback
    }

    // Get public URL
    const { data: { publicUrl } } = supabase.storage
      .from('habitech-media')
      .getPublicUrl(fullPath);

    return publicUrl;
  } catch (err) {
    console.warn('Failed uploading to Supabase Storage, using Base64 fallback:', err);
    return base64Str;
  } finally {
    if (window.setGlobalLoading) window.setGlobalLoading(false);
  }
};

const processPaymentPlanFiles = async (paymentPlan, projectId) => {
  if (!paymentPlan) return [];
  const updatedPlan = await Promise.all(paymentPlan.map(async (hito) => {
    if (!hito.payments) return hito;
    const updatedPayments = await Promise.all(hito.payments.map(async (pay) => {
      if (!pay.files) return pay;
      const updatedFiles = await Promise.all(pay.files.map(async (file) => {
        if (file.fileBase64 && file.fileBase64.startsWith('data:')) {
          const publicUrl = await uploadFileToStorage(`payments/${projectId}`, file.fileBase64);
          return {
            ...file,
            fileBase64: publicUrl
          };
        }
        return file;
      }));
      return { ...pay, files: updatedFiles };
    }));
    return { ...hito, payments: updatedPayments };
  }));
  return updatedPlan;
};

// Mapping helpers to translate Postgres snake_case to React camelCase
const mapTransactionToCamel = (t) => {
  if (!t) return null;
  const parsedChequera = t.chequera || extractChequera(t.description) || null;
  return {
    id: t.id,
    projectId: t.project_id || 'general',
    projectName: t.project_name,
    type: t.type,
    category: t.category,
    description: t.description,
    amount: parseFloat(t.amount) || 0,
    date: t.date,
    receiptBase64: t.receipt_base64 || null,
    personnelId: t.personnel_id || null,
    personnelName: t.personnel_name || null,
    chequera: parsedChequera,
    account: parsedChequera,
    method: t.method || parsedChequera || 'Transferencia',
    createdAt: t.created_at
  };
};

const mapTransactionToSnake = (t) => {
  if (!t) return null;
  const res = {
    id: t.id,
    project_id: t.projectId === 'general' ? null : (t.projectId || null),
    project_name: t.projectName || 'General',
    type: t.type,
    category: t.category || 'general',
    description: t.description || '',
    amount: Number(t.amount) || 0,
    date: t.date || new Date().toISOString().split('T')[0],
    personnel_id: t.personnelId || null,
    personnel_name: t.personnelName || null
  };
  if (t.receiptBase64 !== undefined) {
    res.receipt_base64 = t.receiptBase64;
  }
  return res;
};

const mapPersonnelToCamel = (p) => {
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    documentId: p.document_id,
    phone1: p.phone_1,
    phone2: p.phone_2,
    documentBase64: p.document_base_64 || p.document_base64 || null,
    arlBase64: p.arl_base_64 || p.arl_base64 || null,
    jobTitle: p.job_title,
    createdAt: p.created_at
  };
};

const mapPersonnelToSnake = (p) => {
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    document_id: p.documentId,
    phone_1: p.phone1,
    phone_2: p.phone2,
    document_base_64: p.documentBase64,
    arl_base_64: p.arlBase64,
    job_title: p.jobTitle
  };
};

const mapProjectToCamel = (p) => {
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    clientName: p.client_name,
    clientPhone: p.client_phone,
    clientEmail: p.client_email,
    clientDocumentId: p.client_document_id || p.clientDocumentId || '',
    location: p.location,
    status: p.status,
    totalCost: parseFloat(p.total_cost) || 0,
    startDate: p.start_date,
    endDate: p.end_date,
    progress: p.progress,
    budgetItems: p.budget_items || [],
    paymentPlan: p.payment_plan || [],
    managerName: p.manager_name,
    managerPhone: p.manager_phone,
    phases: p.phases || [],
    contacts: p.contacts || [],
    notes: p.notes || []
  };
};

const mapProjectToSnake = (p) => {
  if (!p) return null;
  return {
    id: p.id,
    name: p.name,
    client_name: p.clientName,
    client_phone: p.clientPhone || null,
    client_email: p.clientEmail || null,
    client_document_id: p.clientDocumentId || null,
    location: p.location || { lat: 6.2518, lng: -75.5636, address: 'Medellín, Colombia' },
    status: p.status || 'planning',
    total_cost: Number(p.totalCost) || 0,
    start_date: p.startDate || null,
    end_date: p.endDate || null,
    progress: Math.round(Number(p.progress) || 0),
    budget_items: p.budgetItems || [],
    payment_plan: p.paymentPlan || [],
    manager_name: p.managerName || null,
    manager_phone: p.managerPhone || null,
    phases: p.phases || [],
    contacts: p.contacts || [],
    notes: p.notes || []
  };
};

// Seeding default demo data in Supabase if empty
export const seedMockData = async () => {
  try {
    const { count, error } = await supabase
      .from('projects')
      .select('*', { count: 'exact', head: true });

    if (error) {
      console.warn('Could not check project count. Make sure SQL schema has been executed in Supabase SQL editor.', error);
      return;
    }

    if (count === 0) {
      const defaultProjects = [
        {
          id: '1',
          name: 'Condominio Altamira - Torre 1',
          client_name: 'Alejandro Restrepo',
          client_phone: '+57 312 456 7890',
          client_email: 'alejandro.restrepo@email.com',
          client_document_id: '1020304050',
          location: {
            lat: 6.2518,
            lng: -75.5636,
            address: 'Carrera 43A #1-50, Poblado, Medellín'
          },
          status: 'active',
          total_cost: 120000000,
          start_date: '2026-01-15',
          end_date: '2026-12-20',
          progress: 45,
          budget_items: [
            { name: 'Cimentación y estructura', estimated: 35000000, actual: 36500000, category: 'materials' },
            { name: 'Mano de obra (Estructura)', estimated: 25000000, actual: 24000000, category: 'labor' },
            { name: 'Redes Hidrosanitarias', estimated: 15000000, actual: 12000000, category: 'materials' },
            { name: 'Mampostería y revoques', estimated: 20000000, actual: 5000000, category: 'labor' },
            { name: 'Licencia de construcción', estimated: 8000000, actual: 8200000, category: 'permits' },
            { name: 'Acabados y carpintería', estimated: 17000000, actual: 0, category: 'materials' }
          ],
          payment_plan: [
            { id: 'p1', name: 'Cuota Inicial / Firma de Contrato', percentage: 30, amount: 36000000, dueDate: '2026-01-16', status: 'paid', paidDate: '2026-01-16' },
            { id: 'p2', name: 'Vaciado de Losa de Tercer Piso', percentage: 30, amount: 36000000, dueDate: '2026-05-10', status: 'paid', paidDate: '2026-05-12' },
            { id: 'p3', name: 'Techado e Instalaciones Internas', percentage: 20, amount: 24000000, dueDate: '2026-08-30', status: 'pending', paidDate: null },
            { id: 'p4', name: 'Entrega de Llaves y Acabados', percentage: 20, amount: 24000000, dueDate: '2026-12-15', status: 'pending', paidDate: null }
          ]
        },
        {
          id: '2',
          name: 'Residencia Campo Verde',
          client_name: 'Liliana Patricia Gómez',
          client_phone: '+57 300 765 4321',
          client_email: 'liliana.gomez@email.com',
          client_document_id: '987654321',
          location: {
            lat: 6.2730,
            lng: -75.5925,
            address: 'Calle 10Sur #34-12, Envigado'
          },
          status: 'planning',
          total_cost: 85000000,
          start_date: '2026-07-01',
          end_date: '2027-03-15',
          progress: 5,
          budget_items: [
            { name: 'Movimiento de tierra', estimated: 12000000, actual: 2000000, category: 'labor' },
            { name: 'Cimentación', estimated: 22000000, actual: 0, category: 'materials' },
            { name: 'Estructura metálica', estimated: 25000000, actual: 0, category: 'materials' },
            { name: 'Estudios de suelo y planos', estimated: 6000000, actual: 5800000, category: 'permits' },
            { name: 'Mano de obra general', estimated: 20000000, actual: 0, category: 'labor' }
          ],
          payment_plan: [
            { id: 'r1', name: 'Hito 1: Anticipo de Diseño', percentage: 10, amount: 8500000, dueDate: '2026-06-05', status: 'paid', paidDate: '2026-06-04' },
            { id: 'r2', name: 'Hito 2: Inicio de Movimiento Tierras', percentage: 40, amount: 34000000, dueDate: '2026-07-01', status: 'pending', paidDate: null },
            { id: 'r3', name: 'Hito 3: Estructura y Cubierta', percentage: 30, amount: 25500000, dueDate: '2026-11-15', status: 'pending', paidDate: null },
            { id: 'r4', name: 'Hito 4: Acabados y Acta Final', percentage: 20, amount: 17000000, dueDate: '2027-03-01', status: 'pending', paidDate: null }
          ]
        }
      ];

      const defaultTransactions = [
        { id: 'tx_1', project_id: '1', project_name: 'Condominio Altamira - Torre 1', type: 'income', category: 'client_payment', description: 'Firma de Contrato - Alejandro Restrepo', amount: 36000000, date: '2026-01-16' },
        { id: 'tx_2', project_id: '1', project_name: 'Condominio Altamira - Torre 1', type: 'expense', category: 'permits', description: 'Pago Licencia Curaduría 2', amount: 8200000, date: '2026-01-20' },
        { id: 'tx_3', project_id: '1', project_name: 'Condominio Altamira - Torre 1', type: 'expense', category: 'materials', description: 'Compra de Hierro y Malla Electrosoldada', amount: 18500000, date: '2026-02-05' },
        { id: 'tx_4', project_id: '1', project_name: 'Condominio Altamira - Torre 1', type: 'expense', category: 'labor', description: 'Pago de nómina oficial y ayudantes - Quincena Feb 1', amount: 12000000, date: '2026-02-15' },
        { id: 'tx_5', project_id: '1', project_name: 'Condominio Altamira - Torre 1', type: 'expense', category: 'materials', description: 'Vaciado de concreto premezclado de losa cimiento', amount: 18000000, date: '2026-02-28' },
        { id: 'tx_6', project_id: '1', project_name: 'Condominio Altamira - Torre 1', type: 'expense', category: 'labor', description: 'Pago de nómina oficial y ayudantes - Quincena Feb 2', amount: 12000000, date: '2026-02-28' },
        { id: 'tx_7', project_id: '1', project_name: 'Condominio Altamira - Torre 1', type: 'income', category: 'client_payment', description: 'Vaciado Losa de Tercer Piso - Cuota 2', amount: 36000000, date: '2026-05-12' },
        { id: 'tx_8', project_id: '1', project_name: 'Condominio Altamira - Torre 1', type: 'expense', category: 'materials', description: 'Tuberías PVC de ventilación y desagües', amount: 12000000, date: '2026-05-20' },
        { id: 'tx_9', project_id: '2', project_name: 'Residencia Campo Verde', type: 'expense', category: 'permits', description: 'Pago estudio geotécnico', amount: 5800000, date: '2026-05-28' },
        { id: 'tx_10', project_id: '2', project_name: 'Residencia Campo Verde', type: 'income', category: 'client_payment', description: 'Anticipo de Diseño - Liliana Gómez', amount: 8500000, date: '2026-06-04' },
        { id: 'tx_11', project_id: '2', project_name: 'Residencia Campo Verde', type: 'expense', category: 'labor', description: 'Primer abono a maquinaria de excavación', amount: 2000000, date: '2026-06-10' }
      ];

      await supabase.from('projects').insert(defaultProjects);
      await supabase.from('transactions').insert(defaultTransactions);
      console.log('Supabase mock data seeded successfully.');
    }

    // Seed default portfolio data if empty
    const { count: portCount, error: portError } = await supabase
      .from('portfolio')
      .select('*', { count: 'exact', head: true });

    if (!portError && portCount === 0) {
      const defaultPortfolio = [
        {
          id: 'p_1',
          code: 'CA-1',
          title: 'Casa Campestre Premium',
          description: 'Hermoso diseño de casa campestre de un solo piso. Cuenta con una distribución abierta que conecta una sala con chimenea, comedor y cocina americana. Incluye 3 habitaciones, 2 baños y una terraza exterior con zona de asados.',
          main_image: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDAiIGhlaWdodD0iNjAwIiB2aWV3Qm94PSIwIDAgODAwIDYwMCI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iIzFlMjkzYiIvPjxwYXRoIGQ9Ik00MDAgMTUwIEw2MDAgMzUwIEgyMDAgWiIgZmlsbD0iI2ZmNmQwMCIvPjxyZWN0IHg9IjI1MCIgeT0iMzUwIiB3aWR0aD0iMzAwIiBoZWlnaHQ9IjE1MCIgZmlsbD0iI2UyZThmMCIvPjxyZWN0IHg9IjM3MCIgeT0iNDAwIiB3aWR0aD0iNjAiIGhlaWdodD0iMTAwIiBmaWxsPSIjMGYxNzJhIi8+PGNpcmNsZSBjeD0iMzg1IiBjeT0iNDUwIiByPSI0IiBmaWxsPSIjZTJlOGYwIi8+PHJlY3QgeD0iMjgwIiB5PSIzODAiIHdpZHRoPSI2MCIgaGVpZ2h0PSI1MCIgZmlsbD0iIzBmMTcyYSIvPjxyZWN0IHg9IjE2MCIgeT0iMzgwIiB3aWR0aD0iNjAiIGhlaWdodD0iNTAiIGZpbGw9IiMwZjE3MmEiLz48L3N2Zz4=',
          blueprint_image: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDAiIGhlaWdodD0iNjAwIiB2aWV3Qm94PSIwIDAgODAwIDYwMCI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iIzBkOTR4OCIvPjxnIHN0cm9rZT0icmdiYSgyNTUsMjU1LDI1NSwwLjUpIiBzdHJva2Utd2lkdGg9IjEiIHN0cm9rZS1kYXNoYXJyYXk9IjUsNSI+PGxpbmUgeDE9IjAiIHkxPSIxMDAiIHgyPSI4MDAiIHkyPSIxMDAiIC8+PGxpbmUgeDE9IjAiIHkxPSIyMDAiIHgyPSI4MDAiIHkyPSIyMDAiIC8+PGxpbmUgeDE9IjAiIHkxPSIzMDAiIHgyPSI4MDAiIHkyPSIzMDAiIC8+PGxpbmUgeDE9IjAiIHkxPSI0MDAiIHgyPSI4MDAiIHkyPSI0MDAiIC8+PGxpbmUgeDE9IjAiIHkxPSI1MDAiIHgyPSI4MDAiIHkyPSI1MDAiIC8+PGxpbmUgeDE9IjEwMCIgeT0iMCIgeDI9IjEwMCIgeTI9IjYwMCIgLz48bGluZSB4MT0iMjAwIiB5MT0iMCIgeDI9IjIwMCIgeTI9IjYwMCIgLz48bGluZSB4MT0iMzAwIiB5MT0iMCIgeDI9IjMwMCIgeTI9IjYwMCIgLz48bGluZSB4MT0iNDAwIiB5MT0iMCIgeDI9IjQwMCIgeTI9IjYwMCIgLz48bGluZSB4MT0iNTAwIiB5MT0iMCIgeDI9IjUwMCIgeTI9IjYwMCIgLz48bGluZSB4MT0iNjAwIiB5MT0iMCIgeDI9IjYwMCIgeTI9IjYwMCIgLz48bGluZSB4MT0iNzAwIiB5MT0iMCIgeDI9IjcwMCIgeTI9IjYwMCIgLz48L2c+PHJlY3QgeD0iMTUwIiB5PSIxNTAiIHdpZHRoPSI1MDAiIGhlaWdodD0iMzAwIiBmaWxsPSJub25lIiBzdHJva2U9IiNmZmYiIHN0cm9rZS13aWR0aD0iNCIvPjxsaW5lIHgxPSIzNTAiIHkxPSIxNTAiIHgyPSIzNTAiIHkyPSI0NTAiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSI0Ii8+PGxpbmUgeDE9IjE1MCIgeTE9IjMwMCIgeDI9IjM1MCIgeTI9IjMwMCIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utd2lkdGg9IjQiLz48dGV4dCB4PSIyNTAiIHk9IjIzMCIgZmlsbD0iI2ZmZiIgZm9udC1zaXplPSIyMCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+SEFCSVRBQ0nTT04gMTwvdGV4dD48dGV4dCB4PSIyNTAiIHk9IjM4MCIgZmlsbD0iI2ZmZiIgZm9udC1zaXplPSIyMCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+SEFCSVRBQ0nTT04gIDI8L3RleHQ+PHRleHQgeD0iNTAwIiB5PSIzMDAiIGZpbGw9IiNmZmYiIGZvbnQtc2l6ZT0iMjAiIHRleHQtYW5jaG9yPSJtaWRkbGUiPlpPTkEgU09DSUFMPC90ZXh0Pjwvc3ZnPg==',
          other_images: [
            'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDAiIGhlaWdodD0iNjAwIiB2aWV3Qm94PSIwIDAgODAwIDYwMCI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iIzExMTgyNyIvPjx0ZXh0IHg9IjUwJSIgeT0iNTAlIiBmaWxsPSIjOTNhM2FmIiBmb250LXNpemU9IjMwIiBmb250LXdlaWdodD0iYm9sZCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+RmFjaGFkYSBQZXJzcGVjdGl2YTwvdGV4dD48L3N2Zz4='
          ],
          video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          construction_systems: ['Tradicional', 'Modular Prefabricado'],
          built_area: 140,
          lot_area: 320,
          logos: [
            'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iIzBmMTcyYSIvPjxjaXJjbGUgY3g9IjUwIiBjeT0iNTAiIHI9IjM1IiBmaWxsPSJub25lIiBzdHJva2U9IiNmZjZkMDAiIHN0cm9rZS13aWR0aD0iNCIvPjx0ZXh0IHg9IjUwIiB5PSI1NSIgZmlsbD0iI2ZmNmQwMCIgZm9udC1zaXplPSIxMiIgZm9udC13ZWlnaHQ9ImJvbGQiIHRleHQtYW5jaG9yPSJtaWRkbGUiPkFMSUFETyAxPC90ZXh0Pjwvc3ZnPg==',
            'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIiB2aWV3Qm94PSIwIDAgMTAwIDEwMCI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iIzBmMTcyYSIvPjxwb2x5Z29uIHBvaW50cz0iNTAsMTUgODUsODAgMTUsODAiIGZpbGw9Im5vbmUiIHN0cm9rZT0iIzEwYjk4MSIgc3Ryb2tlLXdpZHRoPSI0Ii8+PHRleHQgeD0iNTAiIHk9IjY1IiBmaWxsPSIjMTBiOTgxIiBmb250LXNpemU9IjEyIiBmb250LXdlaWdodD0iYm9sZCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+QUxJQURPIDI8L3RleHQ+PC9zdmc+'
          ]
        },
        {
          id: 'p_2',
          code: 'BM-2',
          title: 'Bungalow Moderno Loft',
          description: 'Diseño tipo loft industrial de doble altura. Perfecto para parejas o solteros, con una recámara en mezzanine, sala integrada a cocina de concepto abierto, grandes cristaleras y acabados rústicos en concreto expuesto.',
          main_image: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDAiIGhlaWdodD0iNjAwIiB2aWV3Qm94PSIwIDAgODAwIDYwMCI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iIzExMTgyNyIvPjxyZWN0IHg9IjIwMCIgeT0iMjAwIiB3aWR0aD0iNDAwIiBoZWlnaHQ9IjMwMCIgZmlsbD0iIzQ3NTU2OSIvPjxwb2x5Z29uIHBvaW50cz0iMjAwLDIwMCA2MDAsMjAwIDUwMCwxMDAgMzAwLDEwMCIgZmlsbD0iI2ZmNmQwMCIvPjxyZWN0IHg9IjI1MCIgeT0iMjUwIiB3aWR0aD0iMzAwIiBoZWlnaHQ9IjI1MCIgZmlsbD0iIzA4OTFiMiIvPjxsaW5lIHgxPSI0MDAiIHkxPSIyNTAiIHgyPSI0MDAiIHkyPSI1MDAiIHN0cm9rZT0iIzBmMTcyYSIgc3Ryb2tlLXdpZHRoPSI0Ii8+PC9zdmc+',
          blueprint_image: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSI4MDAiIGhlaWdodD0iNjAwIiB2aWV3Qm94PSIwIDAgODAwIDYwMCI+PHJlY3Qgd2lkdGg9IjEwMCUiIGhlaWdodD0iMTAwJSIgZmlsbD0iIzBkOTR4OCIvPjxnIHN0cm9rZT0icmdiYSgyNTUsMjU1LDI1NSwwLjUpIiBzdHJva2Utd2lkdGg9IjEiIHN0cm9rZS1kYXNoYXJyYXk9IjUsNSI+PC9nPjxyZWN0IHg9IjIwMCIgeT0iMjAwIiB3aWR0aD0iNDAwIiBoZWlnaHQ9IjIwMCIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utd2lkdGg9IjQiLz48dGV4dCB4PSI0MDAiIHk9IjMwMCIgZmlsbD0iI2ZmZiIgZm9udC1zaXplPSIyMCIgdGV4dC1hbmNob3I9Im1pZGRsZSI+TE9GVCBBUkVSPC90ZXh0Pjwvc3ZnPg==',
          other_images: [],
          video_url: '',
          construction_systems: ['Steel Framing', 'Modular Prefabricado'],
          built_area: 85,
          lot_area: 120,
          logos: []
        }
      ];
      await supabase.from('portfolio').insert(defaultPortfolio);
      console.log('Supabase portfolio mock data seeded successfully.');
    }
  } catch (err) {
    console.error('Seeding error:', err);
  }
};

// Adaptive batch fetcher to prevent PostgreSQL 57014 statement timeouts
// when tables contain large Base64 blobs (e.g. receipt_base64, payment_plan files, portfolio images).
const fetchRowsInBatches = async (tableName, { batchSize = 5, orderBy = null, lightSelect = null } = {}) => {
  let idQuery = supabase.from(tableName).select('id');
  if (orderBy) {
    idQuery = idQuery.order(orderBy.column, { ascending: orderBy.ascending ?? false });
  }
  const { data: idRows, error: idError } = await idQuery;
  if (idError) throw idError;
  if (!idRows || idRows.length === 0) return [];

  const allIds = idRows.map(r => r.id);
  const allRows = [];

  for (let i = 0; i < allIds.length; i += batchSize) {
    const chunkIds = allIds.slice(i, i + batchSize);
    const { data: chunkData, error: chunkError } = await supabase
      .from(tableName)
      .select('*')
      .in('id', chunkIds);

    if (!chunkError && chunkData) {
      allRows.push(...chunkData);
      continue;
    }

    // If a batch hits statement timeout (57014) or payload limit, fall back to fetching 1 by 1
    console.warn(`Batch fetch fallback (${tableName}, chunk ${i}-${i + chunkIds.length}):`, chunkError?.code || chunkError?.message);
    for (const singleId of chunkIds) {
      const { data: singleRow, error: singleErr } = await supabase
        .from(tableName)
        .select('*')
        .eq('id', singleId)
        .maybeSingle();

      if (!singleErr && singleRow) {
        allRows.push(singleRow);
      } else if (lightSelect) {
        // Last-resort fallback excluding giant blob column so financial/project metadata is never lost
        console.warn(`Single row heavy fallback (${tableName}, id=${singleId}):`, singleErr?.code || singleErr?.message);
        const { data: lightRow, error: lightErr } = await supabase
          .from(tableName)
          .select(lightSelect)
          .eq('id', singleId)
          .maybeSingle();
        if (!lightErr && lightRow) {
          allRows.push(lightRow);
        }
      } else {
        console.warn(`Skipping unreadable row (${tableName}, id=${singleId}):`, singleErr?.code || singleErr?.message);
      }
    }
  }

  // Preserve original ID ordering
  const rowMap = new Map(allRows.map(r => [r.id, r]));
  return allIds.map(id => rowMap.get(id)).filter(Boolean);
};

// Generic Accessors
export const getAll = async (tableName) => {
  let data;

  if (tableName === 'projects') {
    data = await fetchRowsInBatches('projects', {
      batchSize: 4,
      lightSelect: 'id,name,client_name,client_phone,client_email,client_document_id,location,status,total_cost,start_date,end_date,progress,budget_items,manager_name,manager_phone,phases,contacts,notes,created_at'
    });
    return data.map(mapProjectToCamel);
  }

  if (tableName === 'transactions') {
    data = await fetchRowsInBatches('transactions', {
      batchSize: 12,
      lightSelect: 'id,project_id,project_name,type,category,description,amount,date,created_at'
    });
    return data.map(mapTransactionToCamel);
  }

  if (tableName === 'personnel') {
    data = await fetchRowsInBatches('personnel', {
      batchSize: 10,
      lightSelect: 'id,name,document_id,phone_1,phone_2,job_title,created_at'
    });
    return data.map(mapPersonnelToCamel);
  }

  const { data: rawData, error } = await supabase
    .from(tableName)
    .select('*');

  if (error) throw error;
  return rawData;
};

export const saveItem = async (tableName, item) => {
  if (window.setGlobalLoading) window.setGlobalLoading(true);
  try {
    let itemToSave = item;
    if (tableName === 'projects') {
      // Upload any inline Base64 payment receipts to Storage to keep projects table lightweight
      const processedPlan = item.paymentPlan
        ? await processPaymentPlanFiles(item.paymentPlan, item.id)
        : [];
      itemToSave = mapProjectToSnake({
        ...item,
        paymentPlan: processedPlan
      });
    } else if (tableName === 'transactions') {
      let receiptUrl = item.receiptBase64;
      if (receiptUrl && typeof receiptUrl === 'string' && receiptUrl.startsWith('data:')) {
        receiptUrl = await uploadFileToStorage(`receipts/${item.projectId || 'general'}`, receiptUrl);
      }
      itemToSave = mapTransactionToSnake({
        ...item,
        receiptBase64: receiptUrl
      });
    } else if (tableName === 'personnel') {
      let docUrl = item.documentBase64;
      let arlUrl = item.arlBase64;
      if (docUrl && docUrl.startsWith('data:')) {
        docUrl = await uploadFileToStorage(`personnel/${item.id}/cedula`, docUrl);
      }
      if (arlUrl && arlUrl.startsWith('data:')) {
        arlUrl = await uploadFileToStorage(`personnel/${item.id}/arl`, arlUrl);
      }
      itemToSave = mapPersonnelToSnake({
        ...item,
        documentBase64: docUrl,
        arlBase64: arlUrl
      });
    }

    // Only select('id') on upsert response to avoid transmitting large JSON/base64 payloads back
    const { data, error } = await supabase
      .from(tableName)
      .upsert(itemToSave)
      .select('id');

    if (error) throw error;
    return data;
  } finally {
    if (window.setGlobalLoading) window.setGlobalLoading(false);
  }
};

export const deleteItem = async (tableName, id) => {
  if (window.setGlobalLoading) window.setGlobalLoading(true);
  try {
    const { error } = await supabase
      .from(tableName)
      .delete()
      .eq('id', id);

    if (error) throw error;
    return true;
  } finally {
    if (window.setGlobalLoading) window.setGlobalLoading(false);
  }
};

// Specialized Document Storage
export const saveDocument = async (projId, name, type, fileBase64) => {
  const { data, error } = await supabase
    .from('documents')
    .insert({
      project_id: projId,
      name,
      type,
      file_base64: fileBase64,
      upload_date: new Date().toISOString().split('T')[0]
    })
    .select();

  if (error) throw error;
  return data;
};

export const getDocumentsForProject = async (projId) => {
  const { data, error } = await supabase
    .from('documents')
    .select('*')
    .eq('project_id', projId);

  if (error) throw error;
  return data.map(d => ({
    id: d.id,
    projectId: d.project_id,
    name: d.name,
    type: d.type,
    fileBase64: d.file_base64,
    uploadDate: d.upload_date
  }));
};

// Specialized Progress Gallery Storage
export const saveGalleryItem = async (projId, description, fileBase64, fileType) => {
  const { data, error } = await supabase
    .from('gallery')
    .insert({
      project_id: projId,
      description,
      file_base64: fileBase64,
      file_type: fileType,
      upload_date: new Date().toISOString().split('T')[0]
    })
    .select();

  if (error) throw error;
  return data;
};

export const getGalleryForProject = async (projId) => {
  const { data, error } = await supabase
    .from('gallery')
    .select('*')
    .eq('project_id', projId);

  if (error) throw error;
  return data.map(g => ({
    id: g.id,
    projectId: g.project_id,
    description: g.description,
    fileBase64: g.file_base64,
    fileType: g.file_type,
    uploadDate: g.upload_date
  }));
};

// --- User Management & Auth Services ---

export const loginWithPin = async (email, pin) => {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('email', email.trim().toLowerCase())
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      throw new Error('Usuario no encontrado');
    }
    throw error;
  }

  if (data.pin !== pin) {
    throw new Error('PIN incorrecto');
  }

  return {
    email: data.email,
    name: data.name,
    role: data.role
  };
};

export const getUsers = async () => {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data.map(u => ({
    email: u.email,
    name: u.name,
    role: u.role,
    pin: u.pin,
    createdAt: u.created_at
  }));
};

export const saveUser = async (user) => {
  const { data, error } = await supabase
    .from('users')
    .upsert({
      email: user.email.trim().toLowerCase(),
      name: user.name,
      role: user.role,
      pin: user.pin
    })
    .select();

  if (error) throw error;
  return data;
};

export const deleteUser = async (email) => {
  const { error } = await supabase
    .from('users')
    .delete()
    .eq('email', email);

  if (error) throw error;
  return true;
};

// --- Portfolio Management Services ---

export const getPortfolio = async () => {
  const data = await fetchRowsInBatches('portfolio', {
    batchSize: 3,
    orderBy: { column: 'created_at', ascending: false },
    lightSelect: 'id,code,title,description,video_url,construction_systems,built_area,lot_area,created_at'
  });

  return data.map(item => ({
    id: item.id,
    code: item.code,
    title: item.title,
    description: item.description,
    mainImage: item.main_image || '',
    blueprintImage: item.blueprint_image || '',
    otherImages: item.other_images || [],
    videoUrl: item.video_url || '',
    constructionSystems: item.construction_systems || [],
    builtArea: parseFloat(item.built_area) || 0,
    lotArea: parseFloat(item.lot_area) || 0,
    logos: item.logos || [],
    createdAt: item.created_at
  }));
};

export const savePortfolioItem = async (item) => {
  const itemToSave = {
    id: item.id,
    code: item.code,
    title: item.title,
    description: item.description,
    main_image: item.mainImage,
    blueprint_image: item.blueprintImage,
    other_images: item.otherImages || [],
    video_url: item.videoUrl || '',
    construction_systems: item.constructionSystems || [],
    built_area: item.builtArea,
    lot_area: item.lotArea,
    logos: item.logos || []
  };

  const { data, error } = await supabase
    .from('portfolio')
    .upsert(itemToSave)
    .select();

  if (error) throw error;
  return data;
};

export const deletePortfolioItem = async (id) => {
  const { error } = await supabase
    .from('portfolio')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
};

// --- Specialized Progress Logs Services ---

export const getProgressLogsForProject = async (projId) => {
  const { data, error } = await supabase
    .from('progress_logs')
    .select('*')
    .eq('project_id', projId)
    .order('upload_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data.map(log => ({
    id: log.id,
    projectId: log.project_id,
    description: log.description,
    uploadDate: log.upload_date,
    media: log.media || [],
    createdAt: log.created_at
  }));
};

export const saveProgressLog = async (logItem) => {
  const itemToSave = {
    project_id: logItem.projectId,
    description: logItem.description,
    upload_date: logItem.uploadDate,
    media: logItem.media || []
  };

  if (logItem.id) {
    itemToSave.id = logItem.id;
  }

  const { data, error } = await supabase
    .from('progress_logs')
    .upsert(itemToSave)
    .select();

  if (error) throw error;
  return data;
};

export const deleteProgressLog = async (id) => {
  const { error } = await supabase
    .from('progress_logs')
    .delete()
    .eq('id', id);

  if (error) throw error;
  return true;
};

// --- Agenda & Citas Services ---

const AGENDA_STORAGE_KEY = 'habitech_agenda_events';

export const getAgendaEvents = async () => {
  try {
    const { data, error } = await supabase
      .from('agenda')
      .select('*')
      .order('date', { ascending: true })
      .order('time', { ascending: true });

    if (error) throw error;
    if (data) {
      const mapped = data.map(ev => ({
        id: ev.id,
        title: ev.title,
        type: ev.type,
        date: ev.date,
        time: ev.time,
        duration: ev.duration,
        projectId: ev.project_id,
        projectName: ev.project_name,
        location: ev.location,
        contactName: ev.contact_name,
        contactPhone: ev.contact_phone,
        notes: ev.notes,
        priority: ev.priority,
        status: ev.status,
        attendees: ev.attendees || [],
        createdAt: ev.created_at,
        updatedAt: ev.updated_at
      }));
      try {
        localStorage.setItem(AGENDA_STORAGE_KEY, JSON.stringify(mapped));
      } catch (e) {}
      return mapped;
    }
  } catch (err) {
    console.warn('Supabase agenda fetch fallback to local cache:', err?.message || err);
    try {
      const cached = localStorage.getItem(AGENDA_STORAGE_KEY);
      if (cached) return JSON.parse(cached);
    } catch (e) {
      console.error('Error reading agenda local cache:', e);
    }
  }
  return [];
};

export const saveAgendaEvent = async (event) => {
  const itemToSave = {
    title: event.title,
    type: event.type || 'visita_obra',
    date: event.date,
    time: event.time || '08:00',
    duration: event.duration || 60,
    project_id: event.projectId || null,
    project_name: event.projectName || '',
    location: event.location || '',
    contact_name: event.contactName || '',
    contact_phone: event.contactPhone || '',
    notes: event.notes || '',
    priority: event.priority || 'medium',
    status: event.status || 'scheduled',
    attendees: event.attendees || []
  };

  if (event.id) {
    itemToSave.id = event.id;
  }

  // Always update local cache
  try {
    const cached = JSON.parse(localStorage.getItem(AGENDA_STORAGE_KEY) || '[]');
    const existingIndex = cached.findIndex(e => e.id === event.id);
    const updatedObj = { ...event, ...itemToSave, id: event.id || String(Date.now()) };
    if (existingIndex >= 0) {
      cached[existingIndex] = updatedObj;
    } else {
      cached.push(updatedObj);
    }
    localStorage.setItem(AGENDA_STORAGE_KEY, JSON.stringify(cached));
  } catch (e) {}

  try {
    const { data, error } = await supabase
      .from('agenda')
      .upsert(itemToSave)
      .select();

    if (error) {
      console.warn('Could not save agenda to Supabase, saved locally:', error.message);
      return [{ ...event, id: event.id || String(Date.now()) }];
    }
    return data;
  } catch (err) {
    console.warn('Supabase saveAgendaEvent error, saved locally:', err);
    return [{ ...event, id: event.id || String(Date.now()) }];
  }
};

export const deleteAgendaEvent = async (id) => {
  // Update local cache
  try {
    const cached = JSON.parse(localStorage.getItem(AGENDA_STORAGE_KEY) || '[]');
    const filtered = cached.filter(e => e.id !== id);
    localStorage.setItem(AGENDA_STORAGE_KEY, JSON.stringify(filtered));
  } catch (e) {}

  try {
    const { error } = await supabase
      .from('agenda')
      .delete()
      .eq('id', id);

    if (error) {
      console.warn('Could not delete agenda from Supabase, deleted locally:', error.message);
    }
  } catch (err) {
    console.warn('Supabase deleteAgendaEvent error, deleted locally:', err);
  }
  return true;
};

// --- Contacts Directory Services (Directorio de Contactos y Proveedores) ---

const CONTACTS_STORAGE_KEY = 'habitech_directory_contacts';

const DEFAULT_SAMPLE_CONTACTS = [
  {
    id: 'sample-contact-1',
    name: 'Ferretería Central del Constructor',
    category: 'ferreteria',
    specialty: 'Hierro figurado, cemento gris/blanco, perfiles y tubería',
    phone: '3001234567',
    phone_2: '6044445566',
    email: 'ventas@ferreteriacentral.com',
    address: 'Calle 50 # 45-20',
    city: 'Medellín',
    contactPerson: 'Don Jairo (Asesor comercial)',
    nitOrId: '900.123.456-7',
    notes: 'Despacho a obra en 24h. Crédito a 15 días con orden de compra.',
    createdAt: new Date().toISOString()
  },
  {
    id: 'sample-contact-2',
    name: 'Maestro Carlos Muriel',
    category: 'maestro',
    specialty: 'Mampostería, pañete, enchape de baños y pisos',
    phone: '3109876543',
    phone_2: '',
    email: '',
    address: 'Robledo',
    city: 'Medellín',
    contactPerson: 'Carlos Muriel (Contratista Oficial)',
    nitOrId: '71.234.567',
    notes: 'Cuadrilla de 4 oficiales y 2 ayudantes. Cobra por m² o por hito.',
    createdAt: new Date().toISOString()
  }
];

export const getDirectoryContacts = async () => {
  try {
    const { data, error } = await supabase
      .from('contacts')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    if (data && data.length > 0) {
      const mapped = data.map(c => ({
        id: c.id,
        name: c.name,
        category: c.category || 'ferreteria',
        specialty: c.specialty || '',
        phone: c.phone || '',
        phone_2: c.phone_2 || '',
        email: c.email || '',
        address: c.address || '',
        city: c.city || '',
        projectId: c.project_id || null,
        projectName: c.project_name || '',
        contactPerson: c.contact_person || '',
        nitOrId: c.nit_or_id || '',
        notes: c.notes || '',
        createdAt: c.created_at,
        updatedAt: c.updated_at
      }));
      try {
        localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(mapped));
      } catch (e) {}
      return mapped;
    }
  } catch (err) {
    console.warn('Supabase contacts fetch fallback to local cache:', err?.message || err);
  }

  // Fallback to local storage
  try {
    const cached = localStorage.getItem(CONTACTS_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error('Error reading contacts local cache:', e);
  }

  // Initial seed in local storage if completely empty
  try {
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(DEFAULT_SAMPLE_CONTACTS));
  } catch (e) {}
  return DEFAULT_SAMPLE_CONTACTS;
};

export const saveDirectoryContact = async (contact) => {
  const itemToSave = {
    name: contact.name,
    category: contact.category || 'ferreteria',
    specialty: contact.specialty || '',
    phone: contact.phone || '',
    phone_2: contact.phone_2 || '',
    email: contact.email || '',
    address: contact.address || '',
    city: contact.city || '',
    project_id: contact.projectId || null,
    project_name: contact.projectName || '',
    contact_person: contact.contactPerson || '',
    nit_or_id: contact.nitOrId || '',
    notes: contact.notes || ''
  };

  if (contact.id && !contact.id.startsWith('sample-')) {
    itemToSave.id = contact.id;
  }

  // Always update local cache
  const contactId = contact.id || `contact_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`;
  try {
    const cached = JSON.parse(localStorage.getItem(CONTACTS_STORAGE_KEY) || '[]');
    const existingIndex = cached.findIndex(c => c.id === contact.id);
    const updatedObj = { ...contact, ...itemToSave, id: contactId };
    if (existingIndex >= 0) {
      cached[existingIndex] = updatedObj;
    } else {
      cached.unshift(updatedObj);
    }
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(cached));
  } catch (e) {}

  try {
    const { data, error } = await supabase
      .from('contacts')
      .upsert(itemToSave)
      .select();

    if (error) {
      console.warn('Could not save contact to Supabase, saved locally:', error.message);
      return [{ ...contact, id: contactId }];
    }
    return data;
  } catch (err) {
    console.warn('Supabase saveDirectoryContact error, saved locally:', err);
    return [{ ...contact, id: contactId }];
  }
};

export const deleteDirectoryContact = async (id) => {
  try {
    const cached = JSON.parse(localStorage.getItem(CONTACTS_STORAGE_KEY) || '[]');
    const filtered = cached.filter(c => c.id !== id);
    localStorage.setItem(CONTACTS_STORAGE_KEY, JSON.stringify(filtered));
  } catch (e) {}

  try {
    const { error } = await supabase
      .from('contacts')
      .delete()
      .eq('id', id);

    if (error) {
      console.warn('Could not delete contact from Supabase, deleted locally:', error.message);
    }
  } catch (err) {
    console.warn('Supabase deleteDirectoryContact error, deleted locally:', err);
  }
  return true;
};

// ============================================================================
// REAL ESTATE / ADMINISTRADOR INMOBILIARIO SERVICES (Proyectos, Lotes, Ventas)
// ============================================================================

const RE_PROJECTS_KEY = 'habitech_re_projects';
const RE_UNITS_KEY = 'habitech_re_units';
const RE_SALES_KEY = 'habitech_re_sales';

const readLocalList = (key) => {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('Error reading local key:', key, e);
  }
  return [];
};

const writeLocalList = (key, list) => {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch (e) {
    console.warn('Error writing local key:', key, e);
  }
};

const mapReProjectToCamel = (p) => ({
  id: p.id,
  name: p.name || '',
  location: p.location || '',
  city: p.city || '',
  totalArea: parseFloat(p.total_area ?? p.totalArea) || 0,
  acquisitionCost: parseFloat(p.acquisition_cost ?? p.acquisitionCost) || 0,
  description: p.description || '',
  coverImage: p.cover_image ?? p.coverImage ?? '',
  masterPlanImage: p.master_plan_image ?? p.masterPlanImage ?? '',
  status: p.status || 'active',
  createdAt: p.created_at || p.createdAt || new Date().toISOString()
});

const mapReUnitToCamel = (u) => ({
  id: u.id,
  projectId: u.project_id ?? u.projectId ?? null,
  projectName: u.project_name ?? u.projectName ?? '',
  unitType: u.unit_type ?? u.unitType ?? 'lote',
  code: u.code || '',
  name: u.name || '',
  areaM2: parseFloat(u.area_m2 ?? u.areaM2) || 0,
  location: u.location || '',
  costPrice: parseFloat(u.cost_price ?? u.costPrice) || 0,
  salePrice: parseFloat(u.sale_price ?? u.salePrice) || 0,
  commissionPercent: parseFloat(u.commission_percent ?? u.commissionPercent) || 0,
  status: u.status || 'available',
  images: Array.isArray(u.images) ? u.images : [],
  mapX: u.map_x !== undefined && u.map_x !== null ? Number(u.map_x) : (u.mapX !== undefined && u.mapX !== null ? Number(u.mapX) : null),
  mapY: u.map_y !== undefined && u.map_y !== null ? Number(u.map_y) : (u.mapY !== undefined && u.mapY !== null ? Number(u.mapY) : null),
  notes: u.notes || '',
  createdAt: u.created_at || u.createdAt || new Date().toISOString()
});

const mapReSaleToCamel = (s) => ({
  id: s.id,
  unitId: s.unit_id ?? s.unitId ?? '',
  projectId: s.project_id ?? s.projectId ?? null,
  projectName: s.project_name ?? s.projectName ?? '',
  unitCode: s.unit_code ?? s.unitCode ?? '',
  unitName: s.unit_name ?? s.unitName ?? '',
  unitType: s.unit_type ?? s.unitType ?? 'lote',
  buyerName: s.buyer_name ?? s.buyerName ?? '',
  buyerDocument: s.buyer_document ?? s.buyerDocument ?? '',
  buyerPhone: s.buyer_phone ?? s.buyerPhone ?? '',
  buyerEmail: s.buyer_email ?? s.buyerEmail ?? '',
  sellerName: s.seller_name ?? s.sellerName ?? '',
  sellerEmail: s.seller_email ?? s.sellerEmail ?? '',
  commissionPercent: parseFloat(s.commission_percent ?? s.commissionPercent) || 0,
  commissionAmount: parseFloat(s.commission_amount ?? s.commissionAmount) || 0,
  costPrice: parseFloat(s.cost_price ?? s.costPrice) || 0,
  salePrice: parseFloat(s.sale_price ?? s.salePrice) || 0,
  paymentMode: s.payment_mode ?? s.paymentMode ?? 'credit',
  downPayment: parseFloat(s.down_payment ?? s.downPayment) || 0,
  financedAmount: parseFloat(s.financed_amount ?? s.financedAmount) || 0,
  interestRate: parseFloat(s.interest_rate ?? s.interestRate) || 0,
  interestType: s.interest_type ?? s.interestType ?? 'none',
  totalInterest: parseFloat(s.total_interest ?? s.totalInterest) || 0,
  totalToPay: parseFloat(s.total_to_pay ?? s.totalToPay) || 0,
  installmentsCount: parseInt(s.installments_count ?? s.installmentsCount, 10) || 1,
  frequency: s.frequency || 'monthly',
  startDate: s.start_date ?? s.startDate ?? '',
  installments: Array.isArray(s.installments) ? s.installments : [],
  status: s.status || 'active',
  notes: s.notes || '',
  createdAt: s.created_at || s.createdAt || new Date().toISOString()
});

const processRealEstateInstallmentFiles = async (installments, saleId) => {
  if (!Array.isArray(installments)) return [];
  return Promise.all(
    installments.map(async (corte) => {
      if (!Array.isArray(corte.payments) || corte.payments.length === 0) return corte;
      const updatedPayments = await Promise.all(
        corte.payments.map(async (pay) => {
          if (pay.receiptBase64 && typeof pay.receiptBase64 === 'string' && pay.receiptBase64.startsWith('data:')) {
            const url = await uploadFileToStorage(`real_estate/${saleId}`, pay.receiptBase64);
            return { ...pay, receiptBase64: url };
          }
          return pay;
        })
      );
      return { ...corte, payments: updatedPayments };
    })
  );
};

// --- Real Estate Projects ---
export const getRealEstateProjects = async () => {
  try {
    const data = await fetchRowsInBatches('real_estate_projects', {
      batchSize: 15,
      orderBy: { column: 'created_at', ascending: false }
    });
    const mapped = data.map(mapReProjectToCamel);
    writeLocalList(RE_PROJECTS_KEY, mapped);
    return mapped;
  } catch (err) {
    console.warn('Supabase real_estate_projects fallback to local cache:', err?.message || err);
    return readLocalList(RE_PROJECTS_KEY).map(mapReProjectToCamel);
  }
};

export const saveRealEstateProject = async (project) => {
  const id = project.id || `re_proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  let coverImage = project.coverImage || '';
  let masterPlanImage = project.masterPlanImage || '';
  if (coverImage && coverImage.startsWith('data:')) {
    coverImage = await uploadFileToStorage(`real_estate/projects/${id}/cover`, coverImage);
  }
  if (masterPlanImage && masterPlanImage.startsWith('data:')) {
    masterPlanImage = await uploadFileToStorage(`real_estate/projects/${id}/master_plan`, masterPlanImage);
  }

  const normalized = mapReProjectToCamel({ ...project, id, coverImage, masterPlanImage });
  const list = readLocalList(RE_PROJECTS_KEY);
  const idx = list.findIndex(p => p.id === id);
  if (idx >= 0) list[idx] = normalized;
  else list.unshift(normalized);
  writeLocalList(RE_PROJECTS_KEY, list);

  const row = {
    id,
    name: normalized.name,
    location: normalized.location,
    city: normalized.city,
    total_area: normalized.totalArea,
    acquisition_cost: normalized.acquisitionCost,
    description: normalized.description,
    cover_image: normalized.coverImage || null,
    master_plan_image: normalized.masterPlanImage || null,
    status: normalized.status,
    updated_at: new Date().toISOString()
  };

  try {
    const { error } = await supabase.from('real_estate_projects').upsert(row).select('id');
    if (error) console.warn('Could not save real_estate_project to Supabase (saved locally):', error.message);
  } catch (err) {
    console.warn('Supabase saveRealEstateProject error (saved locally):', err);
  }
  return normalized;
};

export const deleteRealEstateProject = async (id) => {
  const list = readLocalList(RE_PROJECTS_KEY).filter(p => p.id !== id);
  writeLocalList(RE_PROJECTS_KEY, list);
  try {
    const { error } = await supabase.from('real_estate_projects').delete().eq('id', id);
    if (error) console.warn('Could not delete real_estate_project from Supabase:', error.message);
  } catch (err) {
    console.warn('Supabase deleteRealEstateProject error:', err);
  }
  return true;
};

// --- Real Estate Units (Lotes & Propiedades Independientes) ---
export const getRealEstateUnits = async () => {
  try {
    const data = await fetchRowsInBatches('real_estate_units', {
      batchSize: 25,
      orderBy: { column: 'created_at', ascending: false }
    });
    const mapped = data.map(mapReUnitToCamel);
    writeLocalList(RE_UNITS_KEY, mapped);
    return mapped;
  } catch (err) {
    console.warn('Supabase real_estate_units fallback to local cache:', err?.message || err);
    return readLocalList(RE_UNITS_KEY).map(mapReUnitToCamel);
  }
};

export const saveRealEstateUnit = async (unit) => {
  const id = unit.id || `re_unit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const rawImages = Array.isArray(unit.images) ? unit.images : [];
  const processedImages = await Promise.all(
    rawImages.map(async (img) => {
      if (typeof img === 'string' && img.startsWith('data:')) {
        return await uploadFileToStorage(`real_estate/units/${id}`, img);
      }
      return img;
    })
  );

  const normalized = mapReUnitToCamel({ ...unit, id, images: processedImages });
  const list = readLocalList(RE_UNITS_KEY);
  const idx = list.findIndex(u => u.id === id);
  if (idx >= 0) list[idx] = normalized;
  else list.unshift(normalized);
  writeLocalList(RE_UNITS_KEY, list);

  const row = {
    id,
    project_id: normalized.projectId || null,
    project_name: normalized.projectName || '',
    unit_type: normalized.unitType,
    code: normalized.code,
    name: normalized.name,
    area_m2: normalized.areaM2,
    location: normalized.location,
    cost_price: normalized.costPrice,
    sale_price: normalized.salePrice,
    commission_percent: normalized.commissionPercent,
    status: normalized.status,
    images: normalized.images,
    map_x: normalized.mapX,
    map_y: normalized.mapY,
    notes: normalized.notes,
    updated_at: new Date().toISOString()
  };

  try {
    const { error } = await supabase.from('real_estate_units').upsert(row).select('id');
    if (error) console.warn('Could not save real_estate_unit to Supabase (saved locally):', error.message);
  } catch (err) {
    console.warn('Supabase saveRealEstateUnit error (saved locally):', err);
  }
  return normalized;
};

export const saveRealEstateUnitsBulk = async (units) => {
  const normalizedList = units.map((u, idx) =>
    mapReUnitToCamel({
      ...u,
      id: u.id || `re_unit_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`
    })
  );
  const existing = readLocalList(RE_UNITS_KEY);
  const map = new Map(existing.map(item => [item.id, item]));
  normalizedList.forEach(item => map.set(item.id, item));
  writeLocalList(RE_UNITS_KEY, Array.from(map.values()));

  const rows = normalizedList.map(u => ({
    id: u.id,
    project_id: u.projectId || null,
    project_name: u.projectName || '',
    unit_type: u.unitType,
    code: u.code,
    name: u.name,
    area_m2: u.areaM2,
    location: u.location,
    cost_price: u.costPrice,
    sale_price: u.salePrice,
    commission_percent: u.commissionPercent,
    status: u.status,
    notes: u.notes,
    updated_at: new Date().toISOString()
  }));

  try {
    const { error } = await supabase.from('real_estate_units').upsert(rows).select('id');
    if (error) console.warn('Could not bulk save real_estate_units to Supabase (saved locally):', error.message);
  } catch (err) {
    console.warn('Supabase saveRealEstateUnitsBulk error (saved locally):', err);
  }
  return normalizedList;
};

export const deleteRealEstateUnit = async (id) => {
  const list = readLocalList(RE_UNITS_KEY).filter(u => u.id !== id);
  writeLocalList(RE_UNITS_KEY, list);
  try {
    const { error } = await supabase.from('real_estate_units').delete().eq('id', id);
    if (error) console.warn('Could not delete real_estate_unit from Supabase:', error.message);
  } catch (err) {
    console.warn('Supabase deleteRealEstateUnit error:', err);
  }
  return true;
};

// --- Real Estate Sales & Credit Schedules (Cortes) ---
export const getRealEstateSales = async () => {
  try {
    const data = await fetchRowsInBatches('real_estate_sales', {
      batchSize: 10,
      orderBy: { column: 'created_at', ascending: false }
    });
    const mapped = data.map(mapReSaleToCamel);
    writeLocalList(RE_SALES_KEY, mapped);
    return mapped;
  } catch (err) {
    console.warn('Supabase real_estate_sales fallback to local cache:', err?.message || err);
    return readLocalList(RE_SALES_KEY).map(mapReSaleToCamel);
  }
};

export const saveRealEstateSale = async (sale) => {
  const id = sale.id || `re_sale_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const processedInstallments = await processRealEstateInstallmentFiles(sale.installments || [], id);
  const normalized = mapReSaleToCamel({ ...sale, id, installments: processedInstallments });

  const list = readLocalList(RE_SALES_KEY);
  const idx = list.findIndex(s => s.id === id);
  if (idx >= 0) list[idx] = normalized;
  else list.unshift(normalized);
  writeLocalList(RE_SALES_KEY, list);

  const row = {
    id,
    unit_id: normalized.unitId,
    project_id: normalized.projectId || null,
    project_name: normalized.projectName || '',
    unit_code: normalized.unitCode,
    unit_name: normalized.unitName,
    unit_type: normalized.unitType,
    buyer_name: normalized.buyerName,
    buyer_document: normalized.buyerDocument,
    buyer_phone: normalized.buyerPhone,
    buyer_email: normalized.buyerEmail,
    seller_name: normalized.sellerName,
    seller_email: normalized.sellerEmail,
    commission_percent: normalized.commissionPercent,
    commission_amount: normalized.commissionAmount,
    cost_price: normalized.costPrice,
    sale_price: normalized.salePrice,
    payment_mode: normalized.paymentMode,
    down_payment: normalized.downPayment,
    financed_amount: normalized.financedAmount,
    interest_rate: normalized.interestRate,
    interest_type: normalized.interestType,
    total_interest: normalized.totalInterest,
    total_to_pay: normalized.totalToPay,
    installments_count: normalized.installmentsCount,
    frequency: normalized.frequency,
    start_date: normalized.startDate || null,
    installments: normalized.installments,
    status: normalized.status,
    notes: normalized.notes,
    updated_at: new Date().toISOString()
  };

  try {
    const { error } = await supabase.from('real_estate_sales').upsert(row).select('id');
    if (error) console.warn('Could not save real_estate_sale to Supabase (saved locally):', error.message);
  } catch (err) {
    console.warn('Supabase saveRealEstateSale error (saved locally):', err);
  }
  return normalized;
};

export const deleteRealEstateSale = async (id) => {
  const list = readLocalList(RE_SALES_KEY).filter(s => s.id !== id);
  writeLocalList(RE_SALES_KEY, list);
  try {
    const { error } = await supabase.from('real_estate_sales').delete().eq('id', id);
    if (error) console.warn('Could not delete real_estate_sale from Supabase:', error.message);
  } catch (err) {
    console.warn('Supabase deleteRealEstateSale error:', err);
  }
  return true;
};

// ============================================================================
// INVENTORY & CONSTRUCTION SURPLUS SERVICES (Inventario y Sobrantes de Obra)
// ============================================================================

const INVENTORY_STORAGE_KEY = 'habitech_inventory_items';

const mapInventoryToCamel = (item) => ({
  id: item.id,
  code: item.code || '',
  name: item.name || '',
  originType: item.origin_type ?? item.originType ?? 'purchase',
  category: item.category || 'materiales',
  quantity: parseFloat(item.quantity) || 0,
  reservedQuantity: parseFloat(item.reserved_quantity ?? item.reservedQuantity) || 0,
  withdrawnQuantity: parseFloat(item.withdrawn_quantity ?? item.withdrawnQuantity) || 0,
  unit: item.unit || 'unidades',
  unitPrice: parseFloat(item.unit_price ?? item.unitPrice) || 0,
  totalPrice: parseFloat(item.total_price ?? item.totalPrice) || 0,
  amountPaid: parseFloat(item.amount_paid ?? item.amountPaid) || 0,
  supplierPayments: Array.isArray(item.supplier_payments ?? item.supplierPayments) ? (item.supplier_payments ?? item.supplierPayments) : [],
  purchaseDate: item.purchase_date ?? item.purchaseDate ?? '',
  supplierName: item.supplier_name ?? item.supplierName ?? '',
  supplierPhone: item.supplier_phone ?? item.supplierPhone ?? '',
  supplierAddress: item.supplier_address ?? item.supplierAddress ?? '',
  currentLocation: item.current_location ?? item.currentLocation ?? '',
  locationAddress: item.location_address ?? item.locationAddress ?? '',
  custodian: item.custodian || '',
  sourceProjectId: item.source_project_id ?? item.sourceProjectId ?? null,
  sourceProjectName: item.source_project_name ?? item.sourceProjectName ?? '',
  condition: item.condition || 'nuevo',
  status: item.status || 'available',
  photoBase64: item.photo_base64 ?? item.photoBase64 ?? '',
  notes: item.notes || '',
  movements: Array.isArray(item.movements) ? item.movements : [],
  createdAt: item.created_at || item.createdAt || new Date().toISOString()
});

export const getInventoryItems = async () => {
  try {
    const data = await fetchRowsInBatches('inventory_items', {
      batchSize: 20,
      orderBy: { column: 'created_at', ascending: false },
      lightSelect: 'id,code,name,origin_type,category,quantity,reserved_quantity,withdrawn_quantity,unit,unit_price,total_price,amount_paid,supplier_payments,purchase_date,supplier_name,supplier_phone,supplier_address,current_location,location_address,custodian,source_project_id,source_project_name,condition,status,notes,movements,created_at'
    });
    const mapped = data.map(mapInventoryToCamel);
    writeLocalList(INVENTORY_STORAGE_KEY, mapped);
    return mapped;
  } catch (err) {
    console.warn('Supabase inventory_items fallback to local cache:', err?.message || err);
    return readLocalList(INVENTORY_STORAGE_KEY).map(mapInventoryToCamel);
  }
};

export const saveInventoryItem = async (item) => {
  const id = item.id || `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  let photoUrl = item.photoBase64 || '';
  if (photoUrl && typeof photoUrl === 'string' && photoUrl.startsWith('data:')) {
    photoUrl = await uploadFileToStorage(`inventory/${id}`, photoUrl);
  }

  const qty = parseFloat(item.quantity) || 0;
  const unitPrice = parseFloat(item.unitPrice) || 0;
  const totalPrice = item.totalPrice !== undefined && item.totalPrice !== ''
    ? parseFloat(item.totalPrice) || 0
    : Math.round(qty * unitPrice);

  const normalized = mapInventoryToCamel({
    ...item,
    id,
    quantity: qty,
    unitPrice,
    totalPrice,
    photoBase64: photoUrl
  });

  const list = readLocalList(INVENTORY_STORAGE_KEY);
  const idx = list.findIndex(i => i.id === id);
  if (idx >= 0) list[idx] = normalized;
  else list.unshift(normalized);
  writeLocalList(INVENTORY_STORAGE_KEY, list);

  const row = {
    id,
    code: normalized.code,
    name: normalized.name,
    origin_type: normalized.originType,
    category: normalized.category,
    quantity: normalized.quantity,
    reserved_quantity: normalized.reservedQuantity,
    withdrawn_quantity: normalized.withdrawnQuantity,
    unit: normalized.unit,
    unit_price: normalized.unitPrice,
    total_price: normalized.totalPrice,
    amount_paid: normalized.amountPaid,
    supplier_payments: normalized.supplierPayments,
    purchase_date: normalized.purchaseDate || null,
    supplier_name: normalized.supplierName,
    supplier_phone: normalized.supplierPhone,
    supplier_address: normalized.supplierAddress,
    current_location: normalized.currentLocation,
    location_address: normalized.locationAddress,
    custodian: normalized.custodian,
    source_project_id: normalized.sourceProjectId || null,
    source_project_name: normalized.sourceProjectName,
    condition: normalized.condition,
    status: normalized.status,
    photo_base64: normalized.photoBase64 || null,
    notes: normalized.notes,
    movements: normalized.movements,
    updated_at: new Date().toISOString()
  };

  try {
    const { error } = await supabase.from('inventory_items').upsert(row).select('id');
    if (error) console.warn('Could not save inventory_item to Supabase (saved locally):', error.message);
  } catch (err) {
    console.warn('Supabase saveInventoryItem error (saved locally):', err);
  }

  return normalized;
};

export const deleteInventoryItem = async (id) => {
  const list = readLocalList(INVENTORY_STORAGE_KEY).filter(i => i.id !== id);
  writeLocalList(INVENTORY_STORAGE_KEY, list);
  try {
    const { error } = await supabase.from('inventory_items').delete().eq('id', id);
    if (error) console.warn('Could not delete inventory_item from Supabase:', error.message);
  } catch (err) {
    console.warn('Supabase deleteInventoryItem error:', err);
  }
  return true;
};





