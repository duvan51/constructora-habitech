import React, { useState, useMemo } from 'react';
import {
  Building2,
  MapPin,
  Plus,
  Search,
  DollarSign,
  TrendingUp,
  Users,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Trash2,
  X,
  Eye,
  Printer,
  CreditCard,
  Layers,
  Home,
  Landmark,
  FileText,
  Percent,
  ArrowLeft,
  Filter,
  RotateCcw,
  Sparkles,
  Check,
  Receipt,
  Image as ImageIcon,
  Map as MapIcon,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Maximize2,
  Upload
} from 'lucide-react';
import { getChequerasList, saveNewChequera } from '../utils/chequeras';

const UNIT_TYPES = [
  { value: 'lote', label: 'Lote / Terreno', icon: '🗺️' },
  { value: 'casa', label: 'Casa', icon: '🏡' },
  { value: 'apartamento', label: 'Apartamento', icon: '🏢' },
  { value: 'finca', label: 'Finca / Parcela', icon: '🌿' },
  { value: 'local', label: 'Local Comercial', icon: '🏪' }
];

const formatCurrency = (value) => {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0
  }).format(Number(value) || 0);
};

const addPeriodToDate = (dateStr, frequency, stepIndex) => {
  const base = dateStr ? new Date(`${dateStr}T12:00:00`) : new Date();
  if (frequency === 'biweekly') {
    base.setDate(base.getDate() + stepIndex * 15);
  } else {
    base.setMonth(base.getMonth() + stepIndex);
  }
  return base.toISOString().split('T')[0];
};

const getCortePaid = (corte) => {
  if (!corte) return 0;
  if (Array.isArray(corte.payments) && corte.payments.length > 0) {
    return corte.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  }
  return corte.status === 'paid' ? Number(corte.amount) || 0 : 0;
};

const getSaleStats = (sale) => {
  const installments = Array.isArray(sale?.installments) ? sale.installments : [];
  const totalContract = Number(sale?.totalToPay) || Number(sale?.salePrice) || 0;
  const totalPaid = installments.reduce((sum, c) => sum + getCortePaid(c), 0);
  const remaining = Math.max(0, totalContract - totalPaid);
  const progressPct = totalContract > 0 ? Math.min(100, Math.round((totalPaid / totalContract) * 100)) : 0;

  const todayStr = new Date().toISOString().split('T')[0];
  let overdueCount = 0;
  let overdueAmount = 0;

  installments.forEach((c) => {
    const paid = getCortePaid(c);
    const rem = Math.max(0, (Number(c.amount) || 0) - paid);
    if (rem > 0 && c.dueDate && c.dueDate < todayStr) {
      overdueCount += 1;
      overdueAmount += rem;
    }
  });

  const grossProfit = (Number(sale?.salePrice) || 0) - (Number(sale?.costPrice) || 0) + (Number(sale?.totalInterest) || 0);
  const commission = Number(sale?.commissionAmount) || 0;
  const netProfit = grossProfit - commission;
  const marginPct = (Number(sale?.salePrice) || 0) > 0 ? (netProfit / Number(sale.salePrice)) * 100 : 0;

  return {
    totalContract,
    totalPaid,
    remaining,
    progressPct,
    overdueCount,
    overdueAmount,
    grossProfit,
    commission,
    netProfit,
    marginPct
  };
};

export default function RealEstateManager({
  reProjects = [],
  reUnits = [],
  reSales = [],
  sellers = [],
  currentUser,
  onSaveProject,
  onDeleteProject,
  onSaveUnit,
  onSaveUnitsBulk,
  onDeleteUnit,
  onSaveSale,
  onDeleteSale,
  onRecordPaymentToLedger
}) {
  const role = currentUser?.role || 'viewer';
  const isAdmin = role === 'admin';
  const isEditor = role === 'editor';
  const isSeller = role === 'seller';
  const isViewer = role === 'viewer';
  const canManageInventory = isAdmin || isEditor;
  const canSeeMargins = isAdmin || isEditor;
  const canSellAndCollect = isAdmin || isEditor || isSeller;

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'projects' | 'inventory' | 'sales' | 'sellers'
  const [selectedProjectId, setSelectedProjectId] = useState(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterScope, setFilterScope] = useState('all'); // 'all' | 'independent' | projectId
  const [filterType, setFilterType] = useState('all');
  const [filterUnitStatus, setFilterUnitStatus] = useState('all');
  const [filterSaleStatus, setFilterSaleStatus] = useState('all'); // 'all' | 'overdue' | 'credit' | 'paid' | 'cash'
  const [filterSeller, setFilterSeller] = useState('all');
  const [filterYear, setFilterYear] = useState(String(new Date().getFullYear()));
  const [filterMonth, setFilterMonth] = useState('all');

  // Chequeras list
  const [chequerasList, setChequerasList] = useState(() => getChequerasList());
  const [showNewChequeraInput, setShowNewChequeraInput] = useState(false);
  const [newChequeraName, setNewChequeraName] = useState('');

  // Modals
  const [projectModal, setProjectModal] = useState(null); // null | projectData
  const [unitModal, setUnitModal] = useState(null); // null | unitData
  const [bulkUnitsModal, setBulkUnitsModal] = useState(null); // null | { projectId, projectName, ... }
  const [saleModalUnit, setSaleModalUnit] = useState(null); // null | unit to sell
  const [activeSaleId, setActiveSaleId] = useState(null); // sale.id open in Credit/Cortes modal
  const [paymentModal, setPaymentModal] = useState(null); // null | { saleId, corteId, corteLabel, maxAmount }
  const [addCorteModal, setAddCorteModal] = useState(null); // null | { saleId, label, dueDate, amount }
  const [previewReceipt, setPreviewReceipt] = useState(null); // null | { title, src }
  const [galleryModal, setGalleryModal] = useState(null); // null | { title, images: [], index: 0 }
  const [placingPinMode, setPlacingPinMode] = useState(false);
  const [placingUnitId, setPlacingUnitId] = useState('');
  const [selectedMapUnitId, setSelectedMapUnitId] = useState(null);
  const [fullScreenMap, setFullScreenMap] = useState(false);

  // Sale Creation Form State
  const [saleForm, setSaleForm] = useState({
    buyerName: '',
    buyerDocument: '',
    buyerPhone: '',
    buyerEmail: '',
    sellerName: '',
    sellerEmail: '',
    customSellerName: '',
    commissionPercent: 3,
    salePrice: 0,
    paymentMode: 'credit', // 'cash' | 'credit'
    downPayment: 0,
    downPaymentPaidNow: true,
    downPaymentMethod: 'Transferencia',
    downPaymentChequera: getChequerasList()[0] || 'Bancolombia Empresas',
    downPaymentReceipt: '',
    interestType: 'none', // 'none' | 'monthly' | 'flat'
    interestRate: 0,
    installmentsCount: 12,
    frequency: 'monthly', // 'monthly' | 'biweekly' | 'custom'
    startDate: new Date().toISOString().split('T')[0],
    firstCorteDate: addPeriodToDate(new Date().toISOString().split('T')[0], 'monthly', 1),
    customCortes: [],
    notes: ''
  });

  // Payment Registration Form State
  const [payForm, setPayForm] = useState({
    amount: '',
    date: new Date().toISOString().split('T')[0],
    method: 'Transferencia',
    chequera: getChequerasList()[0] || 'Bancolombia Empresas',
    notes: '',
    receiptBase64: ''
  });

  const [isSaving, setIsSaving] = useState(false);

  const monthsList = [
    { value: 'all', label: 'Todos los meses' },
    { value: '01', label: 'Enero' },
    { value: '02', label: 'Febrero' },
    { value: '03', label: 'Marzo' },
    { value: '04', label: 'Abril' },
    { value: '05', label: 'Mayo' },
    { value: '06', label: 'Junio' },
    { value: '07', label: 'Julio' },
    { value: '08', label: 'Agosto' },
    { value: '09', label: 'Septiembre' },
    { value: '10', label: 'Octubre' },
    { value: '11', label: 'Noviembre' },
    { value: '12', label: 'Diciembre' }
  ];

  // Combine registered seller users + historical seller names
  const allSellersOptions = useMemo(() => {
    const map = new Map();
    sellers.forEach((u) => {
      if (u && u.name) {
        map.set(u.name.toLowerCase(), { name: u.name, email: u.email || '', role: u.role || 'seller' });
      }
    });
    reSales.forEach((s) => {
      if (s.sellerName && !map.has(s.sellerName.toLowerCase())) {
        map.set(s.sellerName.toLowerCase(), { name: s.sellerName, email: s.sellerEmail || '', role: 'seller' });
      }
    });
    return Array.from(map.values());
  }, [sellers, reSales]);

  const activeSale = useMemo(() => {
    if (!activeSaleId) return null;
    return reSales.find((s) => s.id === activeSaleId) || null;
  }, [reSales, activeSaleId]);

  const selectedProject = useMemo(() => {
    if (!selectedProjectId) return null;
    return reProjects.find((p) => p.id === selectedProjectId) || null;
  }, [reProjects, selectedProjectId]);

  // Visible sales for current user (if seller, can see all or filter to own; we let sellers see their own sales + open inventory)
  const scopedSales = useMemo(() => {
    return reSales.filter((s) => {
      if (s.status === 'cancelled') return false;
      if (isSeller && currentUser?.email) {
        const matchEmail = s.sellerEmail && s.sellerEmail.toLowerCase() === currentUser.email.toLowerCase();
        const matchName = s.sellerName && currentUser.name && s.sellerName.toLowerCase() === currentUser.name.toLowerCase();
        if (!matchEmail && !matchName) return false;
      }
      if (filterSeller !== 'all' && s.sellerName !== filterSeller) return false;
      if (filterScope === 'independent' && s.projectId) return false;
      if (filterScope !== 'all' && filterScope !== 'independent' && s.projectId !== filterScope) return false;
      if (filterYear !== 'all' || filterMonth !== 'all') {
        const refDate = s.startDate || (s.createdAt ? s.createdAt.split('T')[0] : '');
        if (refDate) {
          const [y, m] = refDate.split('-');
          if (filterYear !== 'all' && y !== filterYear) return false;
          if (filterMonth !== 'all' && m !== filterMonth) return false;
        }
      }
      return true;
    });
  }, [reSales, isSeller, currentUser, filterSeller, filterScope, filterYear, filterMonth]);

  // Global KPIs
  const kpis = useMemo(() => {
    const totalUnits = reUnits.length;
    const availableUnits = reUnits.filter((u) => u.status === 'available').length;
    const reservedUnits = reUnits.filter((u) => u.status === 'reserved').length;
    const creditUnits = reUnits.filter((u) => u.status === 'credit_active').length;
    const soldUnits = reUnits.filter((u) => u.status === 'sold').length;

    let totalSalesValue = 0;
    let totalContractValue = 0;
    let totalCollected = 0;
    let totalReceivable = 0;
    let totalCost = 0;
    let totalCommissions = 0;
    let totalNetProfit = 0;
    let overdueAlerts = [];

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    scopedSales.forEach((sale) => {
      const st = getSaleStats(sale);
      totalSalesValue += Number(sale.salePrice) || 0;
      totalContractValue += st.totalContract;
      totalCollected += st.totalPaid;
      totalReceivable += st.remaining;
      totalCost += Number(sale.costPrice) || 0;
      totalCommissions += st.commission;
      totalNetProfit += st.netProfit;

      (sale.installments || []).forEach((c) => {
        const paid = getCortePaid(c);
        const rem = Math.max(0, (Number(c.amount) || 0) - paid);
        if (rem > 0 && c.dueDate) {
          const due = new Date(`${c.dueDate}T00:00:00`);
          const diffDays = Math.ceil((due - today) / (1000 * 60 * 60 * 24));
          if (diffDays <= 10) {
            overdueAlerts.push({
              saleId: sale.id,
              corteId: c.id,
              corteLabel: c.label,
              buyerName: sale.buyerName,
              buyerPhone: sale.buyerPhone,
              unitLabel: `${sale.unitCode} - ${sale.unitName}`,
              projectName: sale.projectName || 'Propiedad Independiente',
              dueDate: c.dueDate,
              remaining: rem,
              diffDays,
              isOverdue: diffDays < 0,
              isToday: diffDays === 0
            });
          }
        }
      });
    });

    overdueAlerts.sort((a, b) => a.diffDays - b.diffDays);

    const avgMargin = totalSalesValue > 0 ? (totalNetProfit / totalSalesValue) * 100 : 0;

    return {
      totalUnits,
      availableUnits,
      reservedUnits,
      creditUnits,
      soldUnits,
      totalSalesValue,
      totalContractValue,
      totalCollected,
      totalReceivable,
      totalCost,
      totalCommissions,
      totalNetProfit,
      avgMargin,
      overdueAlerts
    };
  }, [reUnits, scopedSales]);

  // Available years for filter
  const availableYears = useMemo(() => {
    const set = new Set([String(new Date().getFullYear())]);
    reSales.forEach((s) => {
      const d = s.startDate || (s.createdAt ? s.createdAt.split('T')[0] : '');
      if (d && d.length >= 4) set.add(d.slice(0, 4));
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [reSales]);

  // Helper: Generate credit installments preview
  const computeCortesSchedule = (form) => {
    const salePrice = Number(form.salePrice) || 0;
    if (form.paymentMode === 'cash') {
      return {
        downPayment: salePrice,
        financedAmount: 0,
        totalInterest: 0,
        totalToPay: salePrice,
        cortes: [
          {
            id: 'corte_cash',
            number: 1,
            label: 'Pago de Contado (100%)',
            dueDate: form.startDate || new Date().toISOString().split('T')[0],
            amount: salePrice,
            capital: salePrice,
            interest: 0,
            status: 'pending',
            payments: []
          }
        ]
      };
    }

    const downPayment = Math.min(salePrice, Math.max(0, Number(form.downPayment) || 0));
    const financedAmount = Math.max(0, salePrice - downPayment);
    const n = Math.max(1, parseInt(form.installmentsCount, 10) || 1);
    const rate = Math.max(0, Number(form.interestRate) || 0);

    let totalInterest = 0;
    if (form.interestType === 'monthly') {
      const periodsFactor = form.frequency === 'biweekly' ? n / 2 : n;
      totalInterest = Math.round(financedAmount * (rate / 100) * periodsFactor);
    } else if (form.interestType === 'flat') {
      totalInterest = Math.round(financedAmount * (rate / 100));
    }

    const totalFinancedWithInterest = financedAmount + totalInterest;
    const totalToPay = downPayment + totalFinancedWithInterest;

    const cortes = [];
    if (downPayment > 0) {
      cortes.push({
        id: 'corte_0',
        number: 0,
        label: 'Cuota Inicial / Separación',
        dueDate: form.startDate || new Date().toISOString().split('T')[0],
        amount: downPayment,
        capital: downPayment,
        interest: 0,
        status: 'pending',
        payments: []
      });
    }

    if (financedAmount > 0) {
      const baseCapital = Math.floor(financedAmount / n);
      const baseInterest = Math.floor(totalInterest / n);
      let accCap = 0;
      let accInt = 0;

      for (let i = 1; i <= n; i++) {
        const isLast = i === n;
        const cap = isLast ? financedAmount - accCap : baseCapital;
        const intr = isLast ? totalInterest - accInt : baseInterest;
        accCap += cap;
        accInt += intr;

        const dueDate = addPeriodToDate(
          form.firstCorteDate || addPeriodToDate(form.startDate, form.frequency, 1),
          form.frequency === 'custom' ? 'monthly' : form.frequency,
          i - 1
        );

        cortes.push({
          id: `corte_${i}`,
          number: i,
          label: `Corte #${i} de ${n}`,
          dueDate,
          amount: cap + intr,
          capital: cap,
          interest: intr,
          status: 'pending',
          payments: []
        });
      }
    }

    return {
      downPayment,
      financedAmount,
      totalInterest,
      totalToPay,
      cortes
    };
  };

  // Open Sale Modal for a Unit
  const openSaleModalForUnit = (unit) => {
    const today = new Date().toISOString().split('T')[0];
    const defaultSeller = isSeller
      ? { name: currentUser?.name || '', email: currentUser?.email || '' }
      : (allSellersOptions[0] || { name: currentUser?.name || '', email: currentUser?.email || '' });

    const defaultDown = Math.round((Number(unit.salePrice) || 0) * 0.2);
    const initialForm = {
      buyerName: '',
      buyerDocument: '',
      buyerPhone: '',
      buyerEmail: '',
      sellerName: defaultSeller.name,
      sellerEmail: defaultSeller.email,
      customSellerName: '',
      commissionPercent: unit.commissionPercent || 3,
      salePrice: Number(unit.salePrice) || 0,
      paymentMode: 'credit',
      downPayment: defaultDown,
      downPaymentPaidNow: true,
      downPaymentMethod: 'Transferencia',
      downPaymentChequera: chequerasList[0] || 'Bancolombia Empresas',
      downPaymentReceipt: '',
      interestType: 'none',
      interestRate: 0,
      installmentsCount: 12,
      frequency: 'monthly',
      startDate: today,
      firstCorteDate: addPeriodToDate(today, 'monthly', 1),
      customCortes: [],
      notes: ''
    };
    const schedule = computeCortesSchedule(initialForm);
    setSaleForm({ ...initialForm, customCortes: schedule.cortes });
    setSaleModalUnit(unit);
  };

  // Recalculate cortes when financing params change
  const updateSaleFormAndSchedule = (patch) => {
    setSaleForm((prev) => {
      const next = { ...prev, ...patch };
      const schedule = computeCortesSchedule(next);
      return { ...next, customCortes: schedule.cortes };
    });
  };

  // File to Base64 helper (with light compression for images)
  const handleReceiptFileUpload = (file, onLoaded, maxDim = 1200, quality = 0.75) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target.result;
      if (file.type.startsWith('image/')) {
        const img = new Image();
        img.src = result;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          onLoaded(canvas.toDataURL('image/jpeg', quality));
        };
      } else {
        onLoaded(result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Multi-image uploader helper for units/properties
  const handleMultipleUnitImages = (fileList) => {
    if (!fileList || fileList.length === 0) return;
    Array.from(fileList).forEach((file) => {
      handleReceiptFileUpload(
        file,
        (compressed) => {
          setUnitModal((prev) => {
            if (!prev) return prev;
            const currentImgs = Array.isArray(prev.images) ? prev.images : [];
            return { ...prev, images: [...currentImgs, compressed] };
          });
        },
        1280,
        0.78
      );
    });
  };

  // Place a lot pin on the project master plan map
  const handleMapImageClick = async (e, projectUnitsList) => {
    if (!placingPinMode || !placingUnitId || !canManageInventory) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.round(((e.clientX - rect.left) / rect.width) * 1000) / 10;
    const yPct = Math.round(((e.clientY - rect.top) / rect.height) * 1000) / 10;
    const clampedX = Math.max(1, Math.min(99, xPct));
    const clampedY = Math.max(1, Math.min(99, yPct));

    const targetUnit = projectUnitsList.find((u) => u.id === placingUnitId);
    if (!targetUnit) return;

    await onSaveUnit({
      ...targetUnit,
      mapX: clampedX,
      mapY: clampedY
    });

    // Auto-select next unplaced unit for fast consecutive placement
    const nextUnplaced = projectUnitsList.find(
      (u) => u.id !== targetUnit.id && (u.mapX === null || u.mapX === undefined)
    );
    if (nextUnplaced) {
      setPlacingUnitId(nextUnplaced.id);
    }
  };

  // Helper to get pin color styling by lot status
  const getPinStyleByStatus = (status) => {
    switch (status) {
      case 'available':
        return { bg: '#10b981', border: '#ecfdf5', glow: '0 0 0 4px rgba(16,185,129,0.35)', label: 'Disponible' };
      case 'reserved':
        return { bg: '#f59e0b', border: '#fffbeb', glow: '0 0 0 4px rgba(245,158,11,0.32)', label: 'Separado' };
      case 'credit_active':
        return { bg: '#06b6d4', border: '#ecfeff', glow: '0 0 0 4px rgba(6,182,212,0.32)', label: 'A Crédito' };
      case 'sold':
        return { bg: '#8b5cf6', border: '#f5f3ff', glow: '0 0 0 3px rgba(139,92,246,0.28)', label: 'Vendido' };
      default:
        return { bg: '#64748b', border: '#f8fafc', glow: 'none', label: status };
    }
  };

  // Save Project Handler
  const handleSubmitProject = async (e) => {
    e.preventDefault();
    if (!projectModal.name?.trim()) return alert('Ingresa el nombre del proyecto inmobiliario.');
    setIsSaving(true);
    try {
      await onSaveProject({
        ...projectModal,
        totalArea: Number(projectModal.totalArea) || 0,
        acquisitionCost: Number(projectModal.acquisitionCost) || 0
      });
      setProjectModal(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Save Unit Handler
  const handleSubmitUnit = async (e) => {
    e.preventDefault();
    if (!unitModal.code?.trim() || !unitModal.name?.trim()) {
      return alert('Ingresa el código y nombre del lote o propiedad.');
    }
    const proj = unitModal.projectId ? reProjects.find((p) => p.id === unitModal.projectId) : null;
    setIsSaving(true);
    try {
      await onSaveUnit({
        ...unitModal,
        projectId: proj ? proj.id : null,
        projectName: proj ? proj.name : '',
        areaM2: Number(unitModal.areaM2) || 0,
        costPrice: Number(unitModal.costPrice) || 0,
        salePrice: Number(unitModal.salePrice) || 0,
        commissionPercent: Number(unitModal.commissionPercent) || 0
      });
      setUnitModal(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Save Bulk Units Handler
  const handleSubmitBulkUnits = async (e) => {
    e.preventDefault();
    const startNum = parseInt(bulkUnitsModal.startNumber, 10) || 1;
    const count = Math.min(100, Math.max(1, parseInt(bulkUnitsModal.count, 10) || 1));
    const prefix = bulkUnitsModal.prefix || 'Lote';
    const unitsToCreate = [];
    for (let i = 0; i < count; i++) {
      const num = startNum + i;
      unitsToCreate.push({
        projectId: bulkUnitsModal.projectId,
        projectName: bulkUnitsModal.projectName,
        unitType: bulkUnitsModal.unitType || 'lote',
        code: `${prefix} ${num}`,
        name: `${prefix} #${num} - ${bulkUnitsModal.projectName}`,
        areaM2: Number(bulkUnitsModal.areaM2) || 0,
        location: bulkUnitsModal.location || '',
        costPrice: Number(bulkUnitsModal.costPrice) || 0,
        salePrice: Number(bulkUnitsModal.salePrice) || 0,
        commissionPercent: Number(bulkUnitsModal.commissionPercent) || 3,
        status: 'available',
        notes: ''
      });
    }
    setIsSaving(true);
    try {
      await onSaveUnitsBulk(unitsToCreate);
      setBulkUnitsModal(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Confirm Sale Creation
  const handleConfirmSale = async (e) => {
    e.preventDefault();
    if (!saleModalUnit) return;
    if (!saleForm.buyerName.trim()) return alert('Ingresa el nombre del comprador.');

    const resolvedSellerName =
      saleForm.sellerName === '__custom__'
        ? saleForm.customSellerName.trim()
        : saleForm.sellerName.trim();

    if (!resolvedSellerName) return alert('Selecciona o ingresa el nombre del vendedor.');

    const salePrice = Number(saleForm.salePrice) || 0;
    if (salePrice <= 0) return alert('Ingresa un precio de venta válido.');

    const commissionPct = Math.max(0, Number(saleForm.commissionPercent) || 0);
    const commissionAmount = Math.round((salePrice * commissionPct) / 100);

    const cortes = (saleForm.customCortes || []).map((c) => ({
      ...c,
      amount: Number(c.amount) || 0,
      capital: Number(c.capital) || Number(c.amount) || 0,
      interest: Number(c.interest) || 0,
      payments: []
    }));

    const totalToPay = cortes.reduce((sum, c) => sum + c.amount, 0);
    const downPayment = saleForm.paymentMode === 'cash' ? salePrice : Math.min(salePrice, Number(saleForm.downPayment) || 0);
    const financedAmount = Math.max(0, salePrice - downPayment);
    const totalInterest = Math.max(0, totalToPay - salePrice);

    const saleId = `re_sale_${Date.now()}`;
    let initialTxToLog = null;

    // If initial down payment (or cash full payment) is marked paid right now, record its payment & ledger tx!
    if (saleForm.downPaymentPaidNow && cortes.length > 0 && cortes[0].amount > 0) {
      const firstCorte = cortes[0];
      const payId = `repay_${Date.now()}`;
      const txId = `tx_re_${Date.now()}`;
      const chequera = saleForm.downPaymentChequera || chequerasList[0] || 'Bancolombia Empresas';

      firstCorte.payments = [
        {
          id: payId,
          amount: firstCorte.amount,
          date: saleForm.startDate || new Date().toISOString().split('T')[0],
          method: saleForm.downPaymentMethod || 'Transferencia',
          chequera,
          notes: saleForm.paymentMode === 'cash' ? 'Pago total de contado' : 'Cuota inicial al cierre de venta',
          receiptBase64: saleForm.downPaymentReceipt || '',
          txId
        }
      ];
      firstCorte.status = 'paid';

      initialTxToLog = {
        id: txId,
        projectId: 'general',
        projectName: saleModalUnit.projectName
          ? `Inmobiliaria: ${saleModalUnit.projectName}`
          : `Inmobiliaria: ${saleModalUnit.name}`,
        type: 'income',
        category: 'real_estate_payment',
        method: saleForm.downPaymentMethod || 'Transferencia',
        chequera,
        account: chequera,
        description: `Inmobiliaria - ${firstCorte.label} | ${saleModalUnit.code} (${saleModalUnit.name}) | Cliente: ${saleForm.buyerName.trim()} | Vendedor: ${resolvedSellerName} [Chequera: ${chequera}]`,
        amount: firstCorte.amount,
        date: saleForm.startDate || new Date().toISOString().split('T')[0],
        receiptBase64: saleForm.downPaymentReceipt || null
      };
    }

    const totalPaidNow = cortes.reduce((sum, c) => sum + getCortePaid(c), 0);
    const isFullyPaid = totalToPay > 0 && totalPaidNow >= totalToPay;

    const newSale = {
      id: saleId,
      unitId: saleModalUnit.id,
      projectId: saleModalUnit.projectId || null,
      projectName: saleModalUnit.projectName || '',
      unitCode: saleModalUnit.code,
      unitName: saleModalUnit.name,
      unitType: saleModalUnit.unitType,
      buyerName: saleForm.buyerName.trim(),
      buyerDocument: saleForm.buyerDocument.trim(),
      buyerPhone: saleForm.buyerPhone.trim(),
      buyerEmail: saleForm.buyerEmail.trim(),
      sellerName: resolvedSellerName,
      sellerEmail: saleForm.sellerEmail || '',
      commissionPercent: commissionPct,
      commissionAmount,
      costPrice: Number(saleModalUnit.costPrice) || 0,
      salePrice,
      paymentMode: saleForm.paymentMode,
      downPayment,
      financedAmount,
      interestRate: Number(saleForm.interestRate) || 0,
      interestType: saleForm.interestType,
      totalInterest,
      totalToPay,
      installmentsCount: saleForm.paymentMode === 'cash' ? 1 : parseInt(saleForm.installmentsCount, 10) || 1,
      frequency: saleForm.frequency,
      startDate: saleForm.startDate,
      installments: cortes,
      status: isFullyPaid ? 'paid' : 'active',
      notes: saleForm.notes.trim()
    };

    const nextUnitStatus = isFullyPaid ? 'sold' : 'credit_active';

    setIsSaving(true);
    try {
      await onSaveSale(newSale);
      await onSaveUnit({ ...saleModalUnit, status: nextUnitStatus });
      if (initialTxToLog && typeof onRecordPaymentToLedger === 'function') {
        await onRecordPaymentToLedger(initialTxToLog);
      }
      setSaleModalUnit(null);
      setActiveSaleId(saleId);
      setActiveTab('sales');
    } finally {
      setIsSaving(false);
    }
  };

  // Register a payment (abono) on a Corte
  const handleSubmitCortePayment = async (e) => {
    e.preventDefault();
    if (!paymentModal) return;
    const sale = reSales.find((s) => s.id === paymentModal.saleId);
    if (!sale) return;

    const amt = Number(payForm.amount) || 0;
    if (amt <= 0) return alert('Ingresa un monto de abono válido mayor a 0.');

    const chequera = payForm.chequera || chequerasList[0] || 'Bancolombia Empresas';
    const payId = `repay_${Date.now()}`;
    const txId = `tx_re_${Date.now()}`;

    const newPayment = {
      id: payId,
      amount: amt,
      date: payForm.date || new Date().toISOString().split('T')[0],
      method: payForm.method || 'Transferencia',
      chequera,
      notes: payForm.notes.trim(),
      receiptBase64: payForm.receiptBase64 || '',
      txId
    };

    let targetCorteLabel = paymentModal.corteLabel || 'Corte';
    const updatedInstallments = (sale.installments || []).map((c) => {
      if (c.id !== paymentModal.corteId) return c;
      targetCorteLabel = c.label;
      const existing = Array.isArray(c.payments) ? c.payments : [];
      const nextPayments = [...existing, newPayment];
      const paid = nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const nextStatus = paid >= (Number(c.amount) || 0) ? 'paid' : 'partial';
      return { ...c, payments: nextPayments, status: nextStatus };
    });

    const totalPaidAfter = updatedInstallments.reduce((sum, c) => sum + getCortePaid(c), 0);
    const totalToPay = Number(sale.totalToPay) || Number(sale.salePrice) || 0;
    const isNowPaid = totalToPay > 0 && totalPaidAfter >= totalToPay;

    const updatedSale = {
      ...sale,
      installments: updatedInstallments,
      status: isNowPaid ? 'paid' : 'active'
    };

    const ledgerTx = {
      id: txId,
      projectId: 'general',
      projectName: sale.projectName ? `Inmobiliaria: ${sale.projectName}` : `Inmobiliaria: ${sale.unitName}`,
      type: 'income',
      category: 'real_estate_payment',
      method: payForm.method || 'Transferencia',
      chequera,
      account: chequera,
      description: `Inmobiliaria - Abono ${targetCorteLabel} | ${sale.unitCode} (${sale.unitName}) | Cliente: ${sale.buyerName} [Chequera: ${chequera}]`,
      amount: amt,
      date: newPayment.date,
      receiptBase64: newPayment.receiptBase64 || null
    };

    setIsSaving(true);
    try {
      await onSaveSale(updatedSale);
      if (isNowPaid) {
        const unit = reUnits.find((u) => u.id === sale.unitId);
        if (unit && unit.status !== 'sold') {
          await onSaveUnit({ ...unit, status: 'sold' });
        }
      }
      if (typeof onRecordPaymentToLedger === 'function') {
        await onRecordPaymentToLedger(ledgerTx);
      }
      setPaymentModal(null);
      setPayForm({
        amount: '',
        date: new Date().toISOString().split('T')[0],
        method: 'Transferencia',
        chequera,
        notes: '',
        receiptBase64: ''
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Delete an abono from a corte (admin/editor)
  const handleDeleteCortePayment = async (sale, corteId, payId) => {
    if (!canManageInventory) return;
    if (!(await window.confirmDialog('¿Eliminar este abono del historial del corte?'))) return;

    const updatedInstallments = (sale.installments || []).map((c) => {
      if (c.id !== corteId) return c;
      const nextPayments = (c.payments || []).filter((p) => p.id !== payId);
      const paid = nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const nextStatus = paid >= (Number(c.amount) || 0) ? 'paid' : paid > 0 ? 'partial' : 'pending';
      return { ...c, payments: nextPayments, status: nextStatus };
    });

    const totalPaidAfter = updatedInstallments.reduce((sum, c) => sum + getCortePaid(c), 0);
    const totalToPay = Number(sale.totalToPay) || Number(sale.salePrice) || 0;
    const isNowPaid = totalToPay > 0 && totalPaidAfter >= totalToPay;

    await onSaveSale({
      ...sale,
      installments: updatedInstallments,
      status: isNowPaid ? 'paid' : 'active'
    });
  };

  // Add Extra Custom Corte to an active sale
  const handleSubmitAddCorte = async (e) => {
    e.preventDefault();
    if (!addCorteModal) return;
    const sale = reSales.find((s) => s.id === addCorteModal.saleId);
    if (!sale) return;
    const amount = Number(addCorteModal.amount) || 0;
    if (amount <= 0) return alert('Ingresa un monto mayor a 0.');

    const nextNum = (sale.installments || []).length + 1;
    const newCorte = {
      id: `corte_extra_${Date.now()}`,
      number: nextNum,
      label: addCorteModal.label.trim() || `Corte Adicional #${nextNum}`,
      dueDate: addCorteModal.dueDate || new Date().toISOString().split('T')[0],
      amount,
      capital: amount,
      interest: 0,
      status: 'pending',
      payments: []
    };

    const nextInstallments = [...(sale.installments || []), newCorte];
    const nextTotal = nextInstallments.reduce((s, c) => s + (Number(c.amount) || 0), 0);

    setIsSaving(true);
    try {
      await onSaveSale({
        ...sale,
        installments: nextInstallments,
        totalToPay: nextTotal,
        status: 'active'
      });
      setAddCorteModal(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Cancel Sale & Release Unit (Admin only)
  const handleCancelSale = async (sale) => {
    if (!isAdmin) return;
    if (!(await window.confirmDialog(`¿Anular la venta de "${sale.unitCode} - ${sale.unitName}" y volver a dejar la unidad DISPONIBLE?`))) return;

    await onSaveSale({ ...sale, status: 'cancelled' });
    const unit = reUnits.find((u) => u.id === sale.unitId);
    if (unit) {
      await onSaveUnit({ ...unit, status: 'available' });
    }
    setActiveSaleId(null);
  };

  // Print clean receipt for a Corte Payment
  const handlePrintPaymentReceipt = (sale, corte, pay) => {
    const stats = getSaleStats(sale);
    const w = window.open('', '_blank', 'width=820,height=720');
    if (!w) return;
    w.document.write(`
      <html>
        <head>
          <title>Recibo Inmobiliario - ${sale.unitCode}</title>
          <style>
            body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; padding: 32px; max-width: 720px; margin: 0 auto; }
            .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #FF6D00; padding-bottom: 16px; margin-bottom: 24px; }
            .brand { font-size: 22px; font-weight: 800; color: #FF6D00; }
            .subtitle { font-size: 12px; color: #475569; text-transform: uppercase; letter-spacing: 1px; }
            .box { border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; margin-bottom: 18px; background: #f8fafc; }
            .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 13px; }
            .amount { font-size: 28px; font-weight: 800; color: #059669; margin: 10px 0; }
            .footer { margin-top: 40px; display: flex; justify-content: space-between; font-size: 12px; color: #475569; }
            .sig { border-top: 1px solid #94a3b8; padding-top: 8px; width: 42%; text-align: center; }
            @media print { .no-print { display: none; } }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <div class="brand">HABITECH SAS</div>
              <div class="subtitle">Constructora e Inmobiliaria · Recibo de Pago</div>
            </div>
            <div style="text-align:right; font-size:12px;">
              <div><strong>Recibo #:</strong> ${pay.id}</div>
              <div><strong>Fecha Pago:</strong> ${pay.date}</div>
            </div>
          </div>
          <div class="box">
            <div class="grid">
              <div><strong>Cliente / Comprador:</strong><br/>${sale.buyerName}</div>
              <div><strong>Documento / Teléfono:</strong><br/>${sale.buyerDocument || 'N/A'} · ${sale.buyerPhone || 'N/A'}</div>
              <div><strong>Propiedad / Lote:</strong><br/>${sale.unitCode} - ${sale.unitName}</div>
              <div><strong>Proyecto:</strong><br/>${sale.projectName || 'Propiedad Independiente'}</div>
              <div><strong>Concepto:</strong><br/>${corte.label}</div>
              <div><strong>Método / Cuenta:</strong><br/>${pay.method} · ${pay.chequera || 'Caja General'}</div>
            </div>
          </div>
          <div class="box" style="text-align:center;">
            <div style="font-size:12px; color:#64748b; text-transform:uppercase; font-weight:700;">Valor Recibido</div>
            <div class="amount">${formatCurrency(pay.amount)}</div>
            <div style="font-size:13px; color:#334155;">
              Total Contrato: <strong>${formatCurrency(stats.totalContract)}</strong> · Total Abonado: <strong>${formatCurrency(stats.totalPaid)}</strong> · Saldo Pendiente: <strong>${formatCurrency(stats.remaining)}</strong>
            </div>
            ${pay.notes ? `<div style="margin-top:8px; font-size:12px; color:#475569;">Nota: ${pay.notes}</div>` : ''}
          </div>
          <div class="footer">
            <div class="sig">Recibido por (Habitech SAS)<br/>Asesor: ${sale.sellerName || 'Administración'}</div>
            <div class="sig">Firma del Cliente<br/>${sale.buyerName}</div>
          </div>
          <div class="no-print" style="text-align:center; margin-top:24px;">
            <button onclick="window.print()" style="padding:10px 24px; background:#FF6D00; color:#fff; border:none; border-radius:8px; font-weight:700; cursor:pointer;">Imprimir / Guardar PDF</button>
          </div>
        </body>
      </html>
    `);
    w.document.close();
  };

  // Filtered Inventory Units
  const filteredUnits = useMemo(() => {
    return reUnits.filter((u) => {
      if (selectedProjectId && activeTab === 'projects') {
        if (u.projectId !== selectedProjectId) return false;
      } else if (activeTab === 'inventory') {
        if (filterScope === 'independent' && u.projectId) return false;
        if (filterScope !== 'all' && filterScope !== 'independent' && u.projectId !== filterScope) return false;
      }
      if (filterType !== 'all' && u.unitType !== filterType) return false;
      if (filterUnitStatus !== 'all' && u.status !== filterUnitStatus) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          (u.code || '').toLowerCase().includes(q) ||
          (u.name || '').toLowerCase().includes(q) ||
          (u.projectName || '').toLowerCase().includes(q) ||
          (u.location || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [reUnits, selectedProjectId, activeTab, filterScope, filterType, filterUnitStatus, searchQuery]);

  // Filtered Sales List
  const filteredSalesList = useMemo(() => {
    return scopedSales.filter((s) => {
      const st = getSaleStats(s);
      if (filterSaleStatus === 'overdue' && st.overdueCount === 0) return false;
      if (filterSaleStatus === 'credit' && (s.paymentMode !== 'credit' || s.status === 'paid')) return false;
      if (filterSaleStatus === 'paid' && s.status !== 'paid') return false;
      if (filterSaleStatus === 'cash' && s.paymentMode !== 'cash') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          (s.buyerName || '').toLowerCase().includes(q) ||
          (s.buyerDocument || '').toLowerCase().includes(q) ||
          (s.unitCode || '').toLowerCase().includes(q) ||
          (s.unitName || '').toLowerCase().includes(q) ||
          (s.projectName || '').toLowerCase().includes(q) ||
          (s.sellerName || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [scopedSales, filterSaleStatus, searchQuery]);

  // Seller Performance Leaderboard
  const sellerPerformance = useMemo(() => {
    const map = new Map();
    scopedSales.forEach((s) => {
      const key = s.sellerName || 'Sin Asignar';
      const st = getSaleStats(s);
      const curr = map.get(key) || {
        sellerName: key,
        sellerEmail: s.sellerEmail || '',
        salesCount: 0,
        creditCount: 0,
        cashCount: 0,
        totalSold: 0,
        totalCollected: 0,
        totalReceivable: 0,
        totalCommission: 0,
        totalNetProfit: 0
      };
      curr.salesCount += 1;
      if (s.paymentMode === 'credit') curr.creditCount += 1;
      else curr.cashCount += 1;
      curr.totalSold += Number(s.salePrice) || 0;
      curr.totalCollected += st.totalPaid;
      curr.totalReceivable += st.remaining;
      curr.totalCommission += st.commission;
      curr.totalNetProfit += st.netProfit;
      map.set(key, curr);
    });
    return Array.from(map.values()).sort((a, b) => b.totalSold - a.totalSold);
  }, [scopedSales]);

  const getUnitStatusBadge = (status) => {
    switch (status) {
      case 'available':
        return <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.35)' }}>Disponible</span>;
      case 'reserved':
        return <span className="badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.35)' }}>Separado</span>;
      case 'credit_active':
        return <span className="badge" style={{ background: 'rgba(6, 182, 212, 0.15)', color: 'var(--primary-cyan)', border: '1px solid rgba(6, 182, 212, 0.35)' }}>A Crédito</span>;
      case 'sold':
        return <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#a78bfa', border: '1px solid rgba(139, 92, 246, 0.35)' }}>Vendido 100%</span>;
      default:
        return <span className="badge">{status}</span>;
    }
  };

  const getUnitTypeInfo = (type) => UNIT_TYPES.find((t) => t.value === type) || UNIT_TYPES[0];

  const resetFilters = () => {
    setSearchQuery('');
    setFilterScope('all');
    setFilterType('all');
    setFilterUnitStatus('all');
    setFilterSaleStatus('all');
    setFilterSeller('all');
    setFilterYear(String(new Date().getFullYear()));
    setFilterMonth('all');
  };

  // Sale Modal live financial calculations
  const saleModalMetrics = useMemo(() => {
    if (!saleModalUnit) return null;
    const salePrice = Number(saleForm.salePrice) || 0;
    const costPrice = Number(saleModalUnit.costPrice) || 0;
    const commissionAmount = Math.round((salePrice * (Number(saleForm.commissionPercent) || 0)) / 100);
    const totalCortes = (saleForm.customCortes || []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const totalInterest = Math.max(0, totalCortes - salePrice);
    const netProfit = salePrice + totalInterest - costPrice - commissionAmount;
    const marginPct = salePrice > 0 ? (netProfit / salePrice) * 100 : 0;
    return { salePrice, costPrice, commissionAmount, totalCortes, totalInterest, netProfit, marginPct };
  }, [saleModalUnit, saleForm]);

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '40px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '15px', marginBottom: '22px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Building2 size={26} style={{ color: '#FF6D00' }} />
              Administrador Inmobiliario y Lotes
            </h1>
            {isSeller && (
              <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.16)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                Perfil Vendedor
              </span>
            )}
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '6px' }}>
            Gestión de proyectos de loteo, lotes y casas independientes, ventas a crédito en cortes, comisiones y margen de ganancia.
          </p>
        </div>

        {/* Quick Create Actions */}
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {canManageInventory && (
            <>
              <button
                className="btn btn-secondary"
                onClick={() =>
                  setProjectModal({
                    id: null,
                    name: '',
                    location: '',
                    city: '',
                    totalArea: '',
                    acquisitionCost: '',
                    description: '',
                    coverImage: '',
                    masterPlanImage: '',
                    status: 'active'
                  })
                }
              >
                <Plus size={16} /> Nuevo Proyecto / Loteo
              </button>
              <button
                className="btn btn-primary"
                onClick={() =>
                  setUnitModal({
                    id: null,
                    projectId: selectedProjectId || '',
                    unitType: 'lote',
                    code: '',
                    name: '',
                    areaM2: '',
                    location: selectedProject?.location || '',
                    costPrice: '',
                    salePrice: '',
                    commissionPercent: 3,
                    status: 'available',
                    images: [],
                    mapX: null,
                    mapY: null,
                    notes: ''
                  })
                }
              >
                <Plus size={16} /> Nuevo Lote / Propiedad
              </button>
            </>
          )}
        </div>
      </div>

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '22px', borderBottom: '1px solid var(--border-glass)', paddingBottom: '12px' }}>
        {[
          { id: 'overview', label: 'Resumen y Ganancias', icon: <TrendingUp size={16} /> },
          { id: 'projects', label: `Proyectos / Loteos (${reProjects.length})`, icon: <Layers size={16} /> },
          { id: 'inventory', label: `Lotes y Propiedades (${reUnits.length})`, icon: <Home size={16} /> },
          { id: 'sales', label: `Ventas y Créditos (${scopedSales.length})`, icon: <CreditCard size={16} /> },
          { id: 'sellers', label: 'Vendedores y Comisiones', icon: <Users size={16} /> }
        ].map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => {
                setActiveTab(t.id);
                if (t.id !== 'projects') setSelectedProjectId(null);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '9px 15px',
                borderRadius: '10px',
                border: active ? '1px solid var(--primary-cyan)' : '1px solid transparent',
                background: active ? 'rgba(6, 182, 212, 0.14)' : 'transparent',
                color: active ? 'var(--primary-cyan)' : 'var(--text-secondary)',
                fontWeight: active ? 700 : 500,
                fontSize: '0.88rem',
                cursor: 'pointer'
              }}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: OVERVIEW & PROFITABILITY                                       */}
      {/* ===================================================================== */}
      {activeTab === 'overview' && (
        <div className="animate-fade-in">
          {/* Filters Row */}
          <div className="glass-panel" style={{ padding: '14px 18px', marginBottom: '20px', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.9rem' }}>
              <Filter size={16} style={{ color: 'var(--primary-cyan)' }} />
              <span>Filtros Inmobiliarios:</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
              <select className="form-control" style={{ width: 'auto', padding: '6px 10px', fontSize: '0.84rem' }} value={filterYear} onChange={(e) => setFilterYear(e.target.value)}>
                <option value="all">Todos los años</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
              <select className="form-control" style={{ width: 'auto', padding: '6px 10px', fontSize: '0.84rem' }} value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)}>
                {monthsList.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
              <select className="form-control" style={{ width: 'auto', maxWidth: '210px', padding: '6px 10px', fontSize: '0.84rem' }} value={filterScope} onChange={(e) => setFilterScope(e.target.value)}>
                <option value="all">Todos (Proyectos + Independientes)</option>
                <option value="independent">Solo Independientes</option>
                {reProjects.map((p) => (
                  <option key={p.id} value={p.id}>Proyecto: {p.name}</option>
                ))}
              </select>
              {!isSeller && (
                <select className="form-control" style={{ width: 'auto', maxWidth: '180px', padding: '6px 10px', fontSize: '0.84rem' }} value={filterSeller} onChange={(e) => setFilterSeller(e.target.value)}>
                  <option value="all">Todos los vendedores</option>
                  {allSellersOptions.map((s) => (
                    <option key={s.name} value={s.name}>{s.name}</option>
                  ))}
                </select>
              )}
              <button className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: '0.8rem' }} onClick={resetFilters}>
                <RotateCcw size={13} /> Limpiar
              </button>
            </div>
          </div>

          {/* Primary KPIs */}
          <div className="metrics-grid" style={{ marginBottom: '22px' }}>
            <div className="glass-panel metric-card">
              <div className="metric-info">
                <h3>Total Ventas Cerradas</h3>
                <div className="metric-value" style={{ color: 'var(--primary-cyan)' }}>{formatCurrency(kpis.totalSalesValue)}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  {scopedSales.length} venta(s) · Contrato c/interés: {formatCurrency(kpis.totalContractValue)}
                </div>
              </div>
              <div className="metric-icon blue"><DollarSign size={22} /></div>
            </div>

            <div className="glass-panel metric-card">
              <div className="metric-info">
                <h3>Total Recaudado</h3>
                <div className="metric-value" style={{ color: 'var(--primary-teal)' }}>{formatCurrency(kpis.totalCollected)}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  Sincronizado con Libro de Caja
                </div>
              </div>
              <div className="metric-icon green"><CheckCircle2 size={22} /></div>
            </div>

            <div className="glass-panel metric-card">
              <div className="metric-info">
                <h3>Cartera por Cobrar (Créditos)</h3>
                <div className="metric-value" style={{ color: 'var(--primary-orange)' }}>{formatCurrency(kpis.totalReceivable)}</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                  {kpis.creditUnits} unidad(es) en financiación activa
                </div>
              </div>
              <div className="metric-icon orange"><Clock size={22} /></div>
            </div>

            {canSeeMargins ? (
              <div className="glass-panel metric-card" style={{ border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                <div className="metric-info">
                  <h3>Ganancia Neta Inmobiliaria</h3>
                  <div className="metric-value" style={{ color: kpis.totalNetProfit >= 0 ? '#10b981' : '#f43f5e' }}>
                    {formatCurrency(kpis.totalNetProfit)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: kpis.avgMargin >= 0 ? '#10b981' : '#f43f5e', marginTop: '4px', fontWeight: 700 }}>
                    Margen Neto: {kpis.avgMargin.toFixed(1)}% · Comisiones: {formatCurrency(kpis.totalCommissions)}
                  </div>
                </div>
                <div className="metric-icon green"><TrendingUp size={22} /></div>
              </div>
            ) : (
              <div className="glass-panel metric-card" style={{ border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                <div className="metric-info">
                  <h3>Mis Comisiones Generadas</h3>
                  <div className="metric-value" style={{ color: '#10b981' }}>{formatCurrency(kpis.totalCommissions)}</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                    Sobre {scopedSales.length} venta(s) registrada(s)
                  </div>
                </div>
                <div className="metric-icon green"><Percent size={22} /></div>
              </div>
            )}
          </div>

          {/* Inventory Summary Strip */}
          <div className="glass-panel" style={{ padding: '16px 22px', marginBottom: '22px', display: 'flex', justifyContent: 'space-around', flexWrap: 'wrap', gap: '16px', textAlign: 'center' }}>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Proyectos / Loteos</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800 }}>{reProjects.length}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Disponibles</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#10b981' }}>{kpis.availableUnits}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Separados</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#f59e0b' }}>{kpis.reservedUnits}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>A Crédito Activo</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--primary-cyan)' }}>{kpis.creditUnits}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Vendidos 100%</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#a78bfa' }}>{kpis.soldUnits}</div>
            </div>
          </div>

          {/* Alerts of Overdue & Upcoming Cortes */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <h3 style={{ margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary-orange)', fontSize: '1.08rem' }}>
              <AlertTriangle size={18} />
              Alertas de Cortes Vencidos y Próximos a Vencer ({kpis.overdueAlerts.length})
            </h3>
            {kpis.overdueAlerts.length === 0 ? (
              <div style={{ padding: '16px 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                ✓ Excelente: No hay cortes en mora ni vencimientos próximos en los siguientes 10 días.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '340px', overflowY: 'auto' }}>
                {kpis.overdueAlerts.map((al, i) => (
                  <div
                    key={`${al.saleId}_${al.corteId}_${i}`}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                      padding: '12px 16px',
                      borderRadius: '10px',
                      background: al.isOverdue ? 'rgba(244, 63, 94, 0.08)' : al.isToday ? 'rgba(245, 158, 11, 0.09)' : 'rgba(6, 182, 212, 0.07)',
                      border: al.isOverdue ? '1px solid rgba(244, 63, 94, 0.3)' : al.isToday ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid rgba(6, 182, 212, 0.25)'
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                        {al.buyerName} <span style={{ fontWeight: 500, color: 'var(--text-secondary)' }}>· {al.unitLabel}</span>
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '3px' }}>
                        {al.projectName} · <strong>{al.corteLabel}</strong> ·{' '}
                        <span style={{ fontWeight: 700, color: al.isOverdue ? '#f43f5e' : al.isToday ? '#f59e0b' : 'var(--primary-cyan)' }}>
                          {al.isOverdue ? `Vencido hace ${Math.abs(al.diffDays)} días (${al.dueDate})` : al.isToday ? `Vence HOY (${al.dueDate})` : `Vence en ${al.diffDays} días (${al.dueDate})`}
                        </span>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <strong style={{ fontSize: '1.05rem', color: al.isOverdue ? '#f43f5e' : 'var(--primary-orange)' }}>
                        {formatCurrency(al.remaining)}
                      </strong>
                      {canSellAndCollect && (
                        <button
                          className="btn btn-primary"
                          style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                          onClick={() => {
                            setActiveSaleId(al.saleId);
                            setPayForm((prev) => ({ ...prev, amount: String(al.remaining) }));
                            setPaymentModal({
                              saleId: al.saleId,
                              corteId: al.corteId,
                              corteLabel: al.corteLabel,
                              maxAmount: al.remaining
                            });
                          }}
                        >
                          Cobrar Corte
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: PROJECTS / LOTEOS                                              */}
      {/* ===================================================================== */}
      {activeTab === 'projects' && !selectedProject && (
        <div className="animate-fade-in">
          {reProjects.length === 0 ? (
            <div className="glass-panel" style={{ padding: '55px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Layers size={46} style={{ color: 'var(--text-muted)', marginBottom: '12px' }} />
              <h3 style={{ margin: '0 0 6px', color: 'var(--text-primary)' }}>Aún no hay proyectos / loteos creados</h3>
              <p style={{ fontSize: '0.88rem', marginBottom: '18px' }}>
                Crea una parcelación o proyecto para agrupar varios lotes, o agrega lotes y casas independientes en la pestaña "Lotes y Propiedades".
              </p>
              {canManageInventory && (
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    setProjectModal({
                      id: null,
                      name: '',
                      location: '',
                      city: '',
                      totalArea: '',
                      acquisitionCost: '',
                      description: '',
                      status: 'active'
                    })
                  }
                >
                  <Plus size={16} /> Crear Primer Proyecto / Loteo
                </button>
              )}
            </div>
          ) : (
            <div className="grid-3">
              {reProjects.map((proj) => {
                const projUnits = reUnits.filter((u) => u.projectId === proj.id);
                const avail = projUnits.filter((u) => u.status === 'available').length;
                const credit = projUnits.filter((u) => u.status === 'credit_active').length;
                const sold = projUnits.filter((u) => u.status === 'sold').length;
                const projSales = reSales.filter((s) => s.projectId === proj.id && s.status !== 'cancelled');
                const soldValue = projSales.reduce((s, item) => s + (Number(item.salePrice) || 0), 0);
                const collected = projSales.reduce((s, item) => s + getSaleStats(item).totalPaid, 0);
                const netProfit = projSales.reduce((s, item) => s + getSaleStats(item).netProfit, 0);
                const pctSold = projUnits.length > 0 ? Math.round(((credit + sold) / projUnits.length) * 100) : 0;

                return (
                  <div key={proj.id} className="glass-panel glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {/* Project Cover Photo */}
                    {(proj.coverImage || proj.masterPlanImage) ? (
                      <div
                        style={{
                          position: 'relative',
                          height: '155px',
                          borderRadius: '10px',
                          overflow: 'hidden',
                          border: '1px solid var(--border-glass)',
                          cursor: 'pointer',
                          background: 'rgba(0,0,0,0.2)'
                        }}
                        onClick={() => setSelectedProjectId(proj.id)}
                      >
                        <img
                          src={proj.coverImage || proj.masterPlanImage}
                          alt={proj.name}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                        {proj.masterPlanImage && (
                          <span style={{
                            position: 'absolute',
                            bottom: '8px',
                            right: '8px',
                            background: 'rgba(15, 23, 42, 0.85)',
                            color: '#34d399',
                            padding: '4px 9px',
                            borderRadius: '999px',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            border: '1px solid rgba(52, 211, 153, 0.4)'
                          }}>
                            <MapIcon size={12} /> Plano Interactivo
                          </span>
                        )}
                      </div>
                    ) : (
                      <div
                        onClick={() => setSelectedProjectId(proj.id)}
                        style={{
                          height: '96px',
                          borderRadius: '10px',
                          border: '1px dashed var(--border-glass)',
                          background: 'linear-gradient(135deg, rgba(255,109,0,0.08), rgba(6,182,212,0.08))',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '4px',
                          color: 'var(--text-muted)',
                          fontSize: '0.78rem',
                          cursor: 'pointer'
                        }}
                      >
                        <ImageIcon size={22} />
                        <span>Sin foto / plano maestro aún</span>
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' }}>
                      <div>
                        <span className="badge" style={{ background: 'rgba(255, 109, 0, 0.14)', color: '#FF6D00', border: '1px solid rgba(255, 109, 0, 0.3)' }}>
                          Proyecto · {projUnits.length} Lotes
                        </span>
                        <h3 style={{ margin: '8px 0 4px', fontSize: '1.15rem', cursor: 'pointer' }} onClick={() => setSelectedProjectId(proj.id)}>
                          {proj.name}
                        </h3>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <MapPin size={13} style={{ color: 'var(--primary-cyan)' }} />
                          <span>{[proj.location, proj.city].filter(Boolean).join(', ') || 'Ubicación pendiente'}</span>
                        </div>
                      </div>
                      {canManageInventory && (
                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button className="btn-icon" title="Editar proyecto" onClick={() => setProjectModal(proj)}>
                            <Edit3 size={14} />
                          </button>
                          {isAdmin && (
                            <button
                              className="btn-icon"
                              style={{ color: 'var(--primary-red)' }}
                              title="Eliminar proyecto"
                              onClick={async () => {
                                if (await window.confirmDialog(`¿Eliminar el proyecto "${proj.name}"? Sus lotes quedarán como independientes si no se borran.`)) {
                                  await onDeleteProject(proj.id);
                                }
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Lots Status Pills */}
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', fontSize: '0.76rem' }}>
                      <span style={{ background: 'rgba(16,185,129,0.12)', color: '#10b981', padding: '3px 8px', borderRadius: '6px', fontWeight: 600 }}>
                        {avail} Disp.
                      </span>
                      <span style={{ background: 'rgba(6,182,212,0.12)', color: 'var(--primary-cyan)', padding: '3px 8px', borderRadius: '6px', fontWeight: 600 }}>
                        {credit} Crédito
                      </span>
                      <span style={{ background: 'rgba(139,92,246,0.12)', color: '#a78bfa', padding: '3px 8px', borderRadius: '6px', fontWeight: 600 }}>
                        {sold} Vendidos
                      </span>
                    </div>

                    {/* Commercial Progress */}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                        <span>Avance Comercial</span>
                        <strong>{pctSold}%</strong>
                      </div>
                      <div className="progress-bar-container" style={{ margin: 0 }}>
                        <div className="progress-bar-fill" style={{ width: `${pctSold}%`, background: 'linear-gradient(90deg, #FF6D00, #10b981)' }} />
                      </div>
                    </div>

                    {/* Financials */}
                    <div style={{ fontSize: '0.82rem', display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '6px', borderTop: '1px solid var(--border-glass)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Vendido:</span>
                        <strong>{formatCurrency(soldValue)}</strong>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Recaudado:</span>
                        <strong style={{ color: 'var(--primary-teal)' }}>{formatCurrency(collected)}</strong>
                      </div>
                      {canSeeMargins && (
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Ganancia Neta:</span>
                          <strong style={{ color: netProfit >= 0 ? '#10b981' : '#f43f5e' }}>{formatCurrency(netProfit)}</strong>
                        </div>
                      )}
                    </div>

                    <button className="btn btn-secondary" style={{ width: '100%', marginTop: 'auto' }} onClick={() => setSelectedProjectId(proj.id)}>
                      Abrir Lotes del Proyecto
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PROJECT DETAIL VIEW (LOTS INSIDE A PROJECT) */}
      {activeTab === 'projects' && selectedProject && (
        <div className="animate-fade-in">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '18px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <button className="btn btn-secondary" onClick={() => { setSelectedProjectId(null); setPlacingPinMode(false); setSelectedMapUnitId(null); }}>
                <ArrowLeft size={16} /> Volver a Proyectos
              </button>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.35rem' }}>{selectedProject.name}</h2>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {[selectedProject.location, selectedProject.city].filter(Boolean).join(', ')}
                  {selectedProject.totalArea > 0 ? ` · Área total: ${selectedProject.totalArea} m²` : ''}
                  {canSeeMargins && selectedProject.acquisitionCost > 0 ? ` · Costo terreno: ${formatCurrency(selectedProject.acquisitionCost)}` : ''}
                </span>
              </div>
            </div>

            {canManageInventory && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  className="btn btn-secondary"
                  onClick={() =>
                    setBulkUnitsModal({
                      projectId: selectedProject.id,
                      projectName: selectedProject.name,
                      unitType: 'lote',
                      prefix: 'Lote',
                      startNumber: reUnits.filter((u) => u.projectId === selectedProject.id).length + 1,
                      count: 10,
                      areaM2: 120,
                      location: selectedProject.location || '',
                      costPrice: 20000000,
                      salePrice: 35000000,
                      commissionPercent: 3
                    })
                  }
                >
                  <Sparkles size={15} /> Generar Varios Lotes
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    setUnitModal({
                      id: null,
                      projectId: selectedProject.id,
                      unitType: 'lote',
                      code: `Lote ${reUnits.filter((u) => u.projectId === selectedProject.id).length + 1}`,
                      name: '',
                      areaM2: '',
                      location: selectedProject.location || '',
                      costPrice: '',
                      salePrice: '',
                      commissionPercent: 3,
                      status: 'available',
                      images: [],
                      mapX: null,
                      mapY: null,
                      notes: ''
                    })
                  }
                >
                  <Plus size={15} /> Agregar Lote
                </button>
              </div>
            )}
          </div>

          {/* INTERACTIVE MASTER PLAN MAP (PLANO DE LOTES DISPONIBLES) */}
          {(() => {
            const projectAllUnits = reUnits.filter((u) => u.projectId === selectedProject.id);
            const availCount = projectAllUnits.filter((u) => u.status === 'available').length;
            const resCount = projectAllUnits.filter((u) => u.status === 'reserved').length;
            const credCount = projectAllUnits.filter((u) => u.status === 'credit_active').length;
            const soldCount = projectAllUnits.filter((u) => u.status === 'sold').length;
            const placedUnits = projectAllUnits.filter((u) => u.mapX !== null && u.mapX !== undefined && u.mapY !== null && u.mapY !== undefined);
            const selectedMapUnit = selectedMapUnitId ? projectAllUnits.find((u) => u.id === selectedMapUnitId) : null;
            const selectedMapSale = selectedMapUnit ? reSales.find((s) => s.unitId === selectedMapUnit.id && s.status !== 'cancelled') : null;

            return (
              <div className="glass-panel" style={{ padding: '18px 20px', marginBottom: '22px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.08rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <MapIcon size={18} style={{ color: '#FF6D00' }} />
                      Plano Maestro — Disponibilidad de Lotes en Vivo
                    </h3>
                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', fontSize: '0.78rem', marginTop: '6px' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
                        <strong>{availCount}</strong> Disponibles
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#f59e0b', display: 'inline-block' }} />
                        <strong>{resCount}</strong> Separados
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#06b6d4', display: 'inline-block' }} />
                        <strong>{credCount}</strong> A Crédito
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                        <span style={{ width: '10px', height: '10px', borderRadius: '50%', background: '#8b5cf6', display: 'inline-block' }} />
                        <strong>{soldCount}</strong> Vendidos
                      </span>
                      <span style={{ color: 'var(--text-muted)' }}>
                        ({placedUnits.length}/{projectAllUnits.length} ubicados en plano)
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {selectedProject.masterPlanImage && (
                      <button
                        type="button"
                        className="btn btn-secondary"
                        style={{ padding: '6px 11px', fontSize: '0.8rem' }}
                        onClick={() => setFullScreenMap(true)}
                      >
                        <Maximize2 size={14} /> Pantalla Completa
                      </button>
                    )}
                    {canManageInventory && selectedProject.masterPlanImage && projectAllUnits.length > 0 && (
                      <button
                        type="button"
                        className={`btn ${placingPinMode ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                        onClick={() => {
                          const nextMode = !placingPinMode;
                          setPlacingPinMode(nextMode);
                          if (nextMode) {
                            setSelectedMapUnitId(null);
                            const firstUnplaced = projectAllUnits.find((u) => u.mapX === null || u.mapX === undefined) || projectAllUnits[0];
                            setPlacingUnitId(firstUnplaced?.id || '');
                          }
                        }}
                      >
                        <Crosshair size={14} /> {placingPinMode ? 'Finalizar Ubicación' : 'Ubicar Lotes en Plano'}
                      </button>
                    )}
                    {canManageInventory && (
                      <label className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px', margin: 0 }}>
                        <Upload size={14} /> {selectedProject.masterPlanImage ? 'Cambiar Plano' : 'Subir Plano del Loteo'}
                        <input
                          type="file"
                          accept="image/*"
                          style={{ display: 'none' }}
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            handleReceiptFileUpload(
                              f,
                              async (compressed) => {
                                await onSaveProject({ ...selectedProject, masterPlanImage: compressed });
                              },
                              1800,
                              0.82
                            );
                          }}
                        />
                      </label>
                    )}
                  </div>
                </div>

                {/* Placement Helper Bar when in placingPinMode */}
                {placingPinMode && selectedProject.masterPlanImage && (
                  <div style={{ marginBottom: '12px', padding: '12px 14px', borderRadius: '10px', background: 'rgba(6, 182, 212, 0.1)', border: '1px solid rgba(6, 182, 212, 0.35)' }}>
                    <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--primary-cyan)', marginBottom: '8px' }}>
                      📍 Modo Ubicación Activo: Selecciona un lote abajo y haz clic en su posición exacta sobre el plano.
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', maxHeight: '105px', overflowY: 'auto' }}>
                      {projectAllUnits.map((u) => {
                        const isPicked = placingUnitId === u.id;
                        const isPlaced = u.mapX !== null && u.mapX !== undefined;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => setPlacingUnitId(u.id)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '8px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              border: isPicked ? '2px solid #FF6D00' : '1px solid var(--border-glass)',
                              background: isPicked ? 'rgba(255,109,0,0.22)' : isPlaced ? 'rgba(16,185,129,0.12)' : 'rgba(255,255,255,0.04)',
                              color: isPicked ? '#FF6D00' : isPlaced ? '#10b981' : 'var(--text-primary)'
                            }}
                          >
                            {isPlaced ? '✓ ' : ''}{u.code}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {!selectedProject.masterPlanImage ? (
                  <div style={{ padding: '32px 16px', textAlign: 'center', border: '2px dashed var(--border-glass)', borderRadius: '12px', color: 'var(--text-secondary)' }}>
                    <MapIcon size={34} style={{ color: 'var(--text-muted)', marginBottom: '8px' }} />
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                      Sube la imagen del plano general o foto aérea del loteo
                    </div>
                    <div style={{ fontSize: '0.82rem' }}>
                      Podrás marcar cada lote sobre el plano para que los vendedores y clientes vean en tiempo real cuáles están disponibles (verde), separados, a crédito o vendidos.
                    </div>
                  </div>
                ) : (
                  <div style={{ position: 'relative', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-glass)', background: 'rgba(0,0,0,0.25)', textAlign: 'center' }}>
                    <div
                      style={{
                        position: 'relative',
                        display: 'inline-block',
                        maxWidth: '100%',
                        cursor: placingPinMode ? 'crosshair' : 'default',
                        userSelect: 'none'
                      }}
                      onClick={(e) => handleMapImageClick(e, projectAllUnits)}
                    >
                      <img
                        src={selectedProject.masterPlanImage}
                        alt={`Plano ${selectedProject.name}`}
                        style={{ maxWidth: '100%', maxHeight: '520px', width: 'auto', height: 'auto', display: 'block' }}
                      />

                      {/* Interactive Pins */}
                      {placedUnits.map((u) => {
                        const pin = getPinStyleByStatus(u.status);
                        const isSelected = selectedMapUnitId === u.id || (placingPinMode && placingUnitId === u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              if (placingPinMode) {
                                setPlacingUnitId(u.id);
                              } else {
                                setSelectedMapUnitId(selectedMapUnitId === u.id ? null : u.id);
                              }
                            }}
                            title={`${u.code} (${pin.label}) — ${formatCurrency(u.salePrice)}`}
                            style={{
                              position: 'absolute',
                              left: `${u.mapX}%`,
                              top: `${u.mapY}%`,
                              transform: `translate(-50%, -50%) scale(${isSelected ? 1.18 : 1})`,
                              background: pin.bg,
                              color: '#ffffff',
                              border: `2px solid ${pin.border}`,
                              boxShadow: isSelected ? '0 0 0 5px rgba(255,109,0,0.55)' : pin.glow,
                              borderRadius: '999px',
                              padding: '3px 8px',
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              whiteSpace: 'nowrap',
                              zIndex: isSelected ? 20 : 10,
                              transition: 'transform 0.15s ease'
                            }}
                          >
                            {u.code}
                          </button>
                        );
                      })}
                    </div>

                    {/* Selected Lot Popup Strip below/over map */}
                    {selectedMapUnit && !placingPinMode && (
                      <div style={{
                        padding: '14px 16px',
                        borderTop: '1px solid var(--border-glass)',
                        background: 'rgba(15, 23, 42, 0.92)',
                        color: '#f8fafc',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '14px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          {selectedMapUnit.images?.[0] && (
                            <img
                              src={selectedMapUnit.images[0]}
                              alt={selectedMapUnit.code}
                              style={{ width: '56px', height: '56px', borderRadius: '8px', objectFit: 'cover', cursor: 'pointer', border: '1px solid rgba(255,255,255,0.2)' }}
                              onClick={() => setGalleryModal({ title: `${selectedMapUnit.code} - ${selectedMapUnit.name}`, images: selectedMapUnit.images, index: 0 })}
                            />
                          )}
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ color: '#FF6D00', fontSize: '0.98rem' }}>{selectedMapUnit.code}</strong>
                              <span style={{ fontWeight: 700 }}>{selectedMapUnit.name}</span>
                              {getUnitStatusBadge(selectedMapUnit.status)}
                            </div>
                            <div style={{ fontSize: '0.84rem', color: '#cbd5e1', marginTop: '3px' }}>
                              Precio: <strong style={{ color: '#38bdf8' }}>{formatCurrency(selectedMapUnit.salePrice)}</strong>
                              {selectedMapUnit.areaM2 > 0 ? ` · Área: ${selectedMapUnit.areaM2} m²` : ''}
                              {selectedMapSale ? ` · Comprador: ${selectedMapSale.buyerName}` : ''}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                          {(selectedMapUnit.status === 'available' || selectedMapUnit.status === 'reserved') && canSellAndCollect ? (
                            <button className="btn btn-primary" style={{ padding: '7px 14px', fontSize: '0.82rem' }} onClick={() => openSaleModalForUnit(selectedMapUnit)}>
                              Vender / Financiar
                            </button>
                          ) : selectedMapSale ? (
                            <button className="btn btn-secondary" style={{ padding: '7px 14px', fontSize: '0.82rem' }} onClick={() => setActiveSaleId(selectedMapSale.id)}>
                              Ver Crédito / Cortes
                            </button>
                          ) : null}
                          {selectedMapUnit.images?.length > 0 && (
                            <button
                              className="btn btn-secondary"
                              style={{ padding: '7px 10px', fontSize: '0.82rem' }}
                              onClick={() => setGalleryModal({ title: `${selectedMapUnit.code} - ${selectedMapUnit.name}`, images: selectedMapUnit.images, index: 0 })}
                            >
                              <ImageIcon size={14} /> Fotos ({selectedMapUnit.images.length})
                            </button>
                          )}
                          <button className="btn-icon" onClick={() => setSelectedMapUnitId(null)}><X size={16} /></button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {filteredUnits.length === 0 ? (
            <div className="glass-panel" style={{ padding: '45px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              Este proyecto aún no tiene lotes creados. Usa <strong>"Generar Varios Lotes"</strong> o <strong>"Agregar Lote"</strong> para comenzar.
            </div>
          ) : (
            <div className="grid-3">
              {filteredUnits.map((unit) => {
                const typeInfo = getUnitTypeInfo(unit.unitType);
                const estProfit = (Number(unit.salePrice) || 0) - (Number(unit.costPrice) || 0);
                const estMargin = (Number(unit.salePrice) || 0) > 0 ? (estProfit / Number(unit.salePrice)) * 100 : 0;
                const linkedSale = reSales.find((s) => s.unitId === unit.id && s.status !== 'cancelled');

                return (
                  <div key={unit.id} className="glass-panel glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {/* Lot Photo Preview */}
                    {unit.images && unit.images.length > 0 && (
                      <div
                        style={{ position: 'relative', height: '135px', borderRadius: '9px', overflow: 'hidden', cursor: 'pointer', border: '1px solid var(--border-glass)' }}
                        onClick={() => setGalleryModal({ title: `${unit.code} - ${unit.name}`, images: unit.images, index: 0 })}
                      >
                        <img src={unit.images[0]} alt={unit.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <span style={{ position: 'absolute', bottom: '6px', right: '6px', background: 'rgba(15,23,42,0.82)', color: '#fff', padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <ImageIcon size={11} /> {unit.images.length}
                        </span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 800, color: '#FF6D00', fontSize: '0.9rem' }}>
                        {typeInfo.icon} {unit.code}
                      </span>
                      {getUnitStatusBadge(unit.status)}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '1rem' }}>{unit.name}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span>
                        {unit.areaM2 > 0 ? `Área: ${unit.areaM2} m² · ` : ''}
                        Comisión: {unit.commissionPercent || 0}%
                      </span>
                      {unit.mapX !== null && unit.mapX !== undefined && (
                        <span style={{ color: '#10b981', fontWeight: 600 }}>📍 En plano</span>
                      )}
                    </div>

                    <div style={{ fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '4px', padding: '10px', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-glass)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Precio Venta:</span>
                        <strong style={{ color: 'var(--primary-cyan)' }}>{formatCurrency(unit.salePrice)}</strong>
                      </div>
                      {canSeeMargins && (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Costo Base:</span>
                            <span>{formatCurrency(unit.costPrice)}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Margen Est.:</span>
                            <strong style={{ color: estProfit >= 0 ? '#10b981' : '#f43f5e' }}>
                              {formatCurrency(estProfit)} ({estMargin.toFixed(1)}%)
                            </strong>
                          </div>
                        </>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '6px' }}>
                      {(unit.status === 'available' || unit.status === 'reserved') && canSellAndCollect ? (
                        <button className="btn btn-primary" style={{ flex: 1, fontSize: '0.82rem', padding: '7px 10px' }} onClick={() => openSaleModalForUnit(unit)}>
                          Vender / Financiar
                        </button>
                      ) : linkedSale ? (
                        <button className="btn btn-secondary" style={{ flex: 1, fontSize: '0.82rem', padding: '7px 10px' }} onClick={() => setActiveSaleId(linkedSale.id)}>
                          Ver Crédito / Cortes
                        </button>
                      ) : null}
                      {canManageInventory && (
                        <>
                          <button className="btn-icon" title="Editar unidad" onClick={() => setUnitModal(unit)}>
                            <Edit3 size={14} />
                          </button>
                          {isAdmin && !linkedSale && (
                            <button
                              className="btn-icon"
                              style={{ color: 'var(--primary-red)' }}
                              title="Eliminar unidad"
                              onClick={async () => {
                                if (await window.confirmDialog(`¿Eliminar "${unit.code}"?`)) {
                                  await onDeleteUnit(unit.id);
                                }
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: INVENTORY (INDEPENDENT PROPERTIES + ALL LOTS)                  */}
      {/* ===================================================================== */}
      {activeTab === 'inventory' && (
        <div className="animate-fade-in">
          {/* Search & Filters */}
          <div className="glass-panel" style={{ padding: '14px 18px', marginBottom: '20px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <input
                type="text"
                className="form-control"
                style={{ paddingLeft: '34px' }}
                placeholder="Buscar lote, casa, código o ubicación..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            </div>

            <select className="form-control" style={{ width: 'auto', fontSize: '0.84rem' }} value={filterScope} onChange={(e) => setFilterScope(e.target.value)}>
              <option value="all">Todos (Proyectos + Independientes)</option>
              <option value="independent">Solo Independientes (Sin proyecto)</option>
              {reProjects.map((p) => (
                <option key={p.id} value={p.id}>Proyecto: {p.name}</option>
              ))}
            </select>

            <select className="form-control" style={{ width: 'auto', fontSize: '0.84rem' }} value={filterType} onChange={(e) => setFilterType(e.target.value)}>
              <option value="all">Todos los tipos</option>
              {UNIT_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.icon} {t.label}</option>
              ))}
            </select>

            <select className="form-control" style={{ width: 'auto', fontSize: '0.84rem' }} value={filterUnitStatus} onChange={(e) => setFilterUnitStatus(e.target.value)}>
              <option value="all">Todos los estados</option>
              <option value="available">Disponible</option>
              <option value="reserved">Separado</option>
              <option value="credit_active">A Crédito</option>
              <option value="sold">Vendido 100%</option>
            </select>
          </div>

          {filteredUnits.length === 0 ? (
            <div className="glass-panel" style={{ padding: '50px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              No se encontraron lotes ni propiedades con los filtros actuales.
            </div>
          ) : (
            <div className="grid-3">
              {filteredUnits.map((unit) => {
                const typeInfo = getUnitTypeInfo(unit.unitType);
                const estProfit = (Number(unit.salePrice) || 0) - (Number(unit.costPrice) || 0);
                const estMargin = (Number(unit.salePrice) || 0) > 0 ? (estProfit / Number(unit.salePrice)) * 100 : 0;
                const linkedSale = reSales.find((s) => s.unitId === unit.id && s.status !== 'cancelled');

                return (
                  <div key={unit.id} className="glass-panel glass-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {/* Property / Lot Photo Preview */}
                    {unit.images && unit.images.length > 0 && (
                      <div
                        style={{ position: 'relative', height: '145px', borderRadius: '9px', overflow: 'hidden', cursor: 'pointer', border: '1px solid var(--border-glass)' }}
                        onClick={() => setGalleryModal({ title: `${unit.code} - ${unit.name}`, images: unit.images, index: 0 })}
                      >
                        <img src={unit.images[0]} alt={unit.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <span style={{ position: 'absolute', bottom: '6px', right: '6px', background: 'rgba(15,23,42,0.82)', color: '#fff', padding: '2px 8px', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <ImageIcon size={11} /> {unit.images.length}
                        </span>
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '0.78rem', fontWeight: 700, color: unit.projectId ? 'var(--primary-cyan)' : '#f59e0b' }}>
                        {unit.projectId ? `📁 ${unit.projectName}` : '⭐ Propiedad Independiente'}
                      </span>
                      {getUnitStatusBadge(unit.status)}
                    </div>

                    <div>
                      <div style={{ fontSize: '0.82rem', color: '#FF6D00', fontWeight: 700 }}>
                        {typeInfo.icon} {typeInfo.label} · {unit.code}
                      </div>
                      <h3 style={{ margin: '3px 0 0', fontSize: '1.05rem' }}>{unit.name}</h3>
                    </div>

                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      {unit.location && (
                        <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                          <MapPin size={12} /> {unit.location}
                        </span>
                      )}
                      <span>
                        {unit.areaM2 > 0 ? `Área: ${unit.areaM2} m² · ` : ''}
                        Comisión Vendedor: {unit.commissionPercent || 0}%
                      </span>
                    </div>

                    <div style={{ fontSize: '0.84rem', display: 'flex', flexDirection: 'column', gap: '4px', padding: '10px', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-glass)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Precio Venta:</span>
                        <strong style={{ color: 'var(--primary-cyan)', fontSize: '0.95rem' }}>{formatCurrency(unit.salePrice)}</strong>
                      </div>
                      {canSeeMargins && (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Costo Base:</span>
                            <span>{formatCurrency(unit.costPrice)}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Margen Estimado:</span>
                            <strong style={{ color: estProfit >= 0 ? '#10b981' : '#f43f5e' }}>
                              {formatCurrency(estProfit)} ({estMargin.toFixed(1)}%)
                            </strong>
                          </div>
                        </>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '6px' }}>
                      {(unit.status === 'available' || unit.status === 'reserved') && canSellAndCollect ? (
                        <button className="btn btn-primary" style={{ flex: 1, fontSize: '0.82rem', padding: '7px 10px' }} onClick={() => openSaleModalForUnit(unit)}>
                          Vender / Financiar
                        </button>
                      ) : linkedSale ? (
                        <button className="btn btn-secondary" style={{ flex: 1, fontSize: '0.82rem', padding: '7px 10px' }} onClick={() => setActiveSaleId(linkedSale.id)}>
                          Ver Crédito / Cortes
                        </button>
                      ) : null}

                      {canManageInventory && (
                        <>
                          <button className="btn-icon" title="Editar" onClick={() => setUnitModal(unit)}>
                            <Edit3 size={14} />
                          </button>
                          {isAdmin && !linkedSale && (
                            <button
                              className="btn-icon"
                              style={{ color: 'var(--primary-red)' }}
                              title="Eliminar"
                              onClick={async () => {
                                if (await window.confirmDialog(`¿Eliminar "${unit.code} - ${unit.name}"?`)) {
                                  await onDeleteUnit(unit.id);
                                }
                              }}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: SALES, CREDITS & CORTES                                        */}
      {/* ===================================================================== */}
      {activeTab === 'sales' && (
        <div className="animate-fade-in">
          <div className="glass-panel" style={{ padding: '14px 18px', marginBottom: '20px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 220px' }}>
              <input
                type="text"
                className="form-control"
                style={{ paddingLeft: '34px' }}
                placeholder="Buscar comprador, cédula, lote o vendedor..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            </div>

            <select className="form-control" style={{ width: 'auto', fontSize: '0.84rem' }} value={filterSaleStatus} onChange={(e) => setFilterSaleStatus(e.target.value)}>
              <option value="all">Todas las ventas</option>
              <option value="overdue">⚠️ Con Cortes en Mora</option>
              <option value="credit">💳 A Crédito Activo</option>
              <option value="cash">💵 De Contado</option>
              <option value="paid">✅ Pagadas 100%</option>
            </select>

            {!isSeller && (
              <select className="form-control" style={{ width: 'auto', fontSize: '0.84rem' }} value={filterSeller} onChange={(e) => setFilterSeller(e.target.value)}>
                <option value="all">Todos los vendedores</option>
                {allSellersOptions.map((s) => (
                  <option key={s.name} value={s.name}>{s.name}</option>
                ))}
              </select>
            )}
          </div>

          {filteredSalesList.length === 0 ? (
            <div className="glass-panel" style={{ padding: '50px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
              No hay ventas registradas con estos filtros. Ve a <strong>"Lotes y Propiedades"</strong> y presiona <strong>"Vender / Financiar"</strong> sobre una unidad disponible.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {filteredSalesList.map((sale) => {
                const st = getSaleStats(sale);
                return (
                  <div
                    key={sale.id}
                    className="glass-panel"
                    style={{
                      padding: '18px 20px',
                      border: st.overdueCount > 0 ? '1px solid rgba(244, 63, 94, 0.4)' : '1px solid var(--border-glass)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, color: '#FF6D00' }}>{sale.unitCode}</span>
                          <span style={{ fontWeight: 700, fontSize: '1.05rem' }}>{sale.unitName}</span>
                          <span className="badge" style={{ background: sale.paymentMode === 'credit' ? 'rgba(6,182,212,0.14)' : 'rgba(16,185,129,0.14)', color: sale.paymentMode === 'credit' ? 'var(--primary-cyan)' : '#10b981' }}>
                            {sale.paymentMode === 'credit' ? `Crédito (${sale.installmentsCount} cortes)` : 'Contado'}
                          </span>
                          {st.overdueCount > 0 && (
                            <span className="badge" style={{ background: 'rgba(244,63,94,0.16)', color: '#f43f5e', border: '1px solid rgba(244,63,94,0.35)' }}>
                              ⚠️ {st.overdueCount} corte(s) vencido(s)
                            </span>
                          )}
                          {sale.status === 'paid' && (
                            <span className="badge" style={{ background: 'rgba(16,185,129,0.16)', color: '#10b981' }}>
                              ✓ Pagado 100%
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '5px', display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
                          <span><strong>Comprador:</strong> {sale.buyerName} {sale.buyerPhone ? `(${sale.buyerPhone})` : ''}</span>
                          <span><strong>Vendedor:</strong> {sale.sellerName || 'N/A'} ({sale.commissionPercent}% = {formatCurrency(st.commission)})</span>
                          <span><strong>Origen:</strong> {sale.projectName || 'Independiente'}</span>
                        </div>
                      </div>

                      <button className="btn btn-primary" style={{ padding: '8px 14px', fontSize: '0.84rem' }} onClick={() => setActiveSaleId(sale.id)}>
                        <CreditCard size={15} /> Gestionar Cortes y Cobros
                      </button>
                    </div>

                    {/* Financial Progress Bar */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '12px', padding: '12px', borderRadius: '10px', background: 'rgba(255,255,255,0.02)', border: '1px solid var(--border-glass)' }}>
                      <div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Total Contrato</div>
                        <div style={{ fontWeight: 700 }}>{formatCurrency(st.totalContract)}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Recaudado ({st.progressPct}%)</div>
                        <div style={{ fontWeight: 700, color: 'var(--primary-teal)' }}>{formatCurrency(st.totalPaid)}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Saldo Pendiente</div>
                        <div style={{ fontWeight: 700, color: st.remaining > 0 ? 'var(--primary-orange)' : '#10b981' }}>{formatCurrency(st.remaining)}</div>
                      </div>
                      {canSeeMargins && (
                        <div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Ganancia Neta / Margen</div>
                          <div style={{ fontWeight: 700, color: st.netProfit >= 0 ? '#10b981' : '#f43f5e' }}>
                            {formatCurrency(st.netProfit)} ({st.marginPct.toFixed(1)}%)
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="progress-bar-container" style={{ margin: 0, height: '8px' }}>
                      <div
                        className="progress-bar-fill"
                        style={{
                          width: `${st.progressPct}%`,
                          background: st.progressPct === 100 ? '#10b981' : st.overdueCount > 0 ? '#f43f5e' : 'var(--primary-cyan)'
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: SELLERS & COMMISSIONS                                          */}
      {/* ===================================================================== */}
      {activeTab === 'sellers' && (
        <div className="glass-panel animate-fade-in" style={{ padding: '22px' }}>
          <h3 style={{ margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Users size={18} style={{ color: 'var(--primary-cyan)' }} />
            Desempeño de Vendedores, Comisiones y Márgenes
          </h3>
          {sellerPerformance.length === 0 ? (
            <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--text-secondary)' }}>
              Aún no hay ventas registradas para calcular comisiones de vendedores.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-glass)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                    <th style={{ padding: '10px 8px' }}>Vendedor</th>
                    <th style={{ padding: '10px 8px', textAlign: 'center' }}>Ventas (Créd. / Cont.)</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Total Vendido</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Recaudado</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Por Cobrar</th>
                    <th style={{ padding: '10px 8px', textAlign: 'right' }}>Comisión Total</th>
                    {canSeeMargins && <th style={{ padding: '10px 8px', textAlign: 'right' }}>Ganancia Neta Empresa</th>}
                  </tr>
                </thead>
                <tbody>
                  {sellerPerformance.map((row) => (
                    <tr key={row.sellerName} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '12px 8px', fontWeight: 700 }}>
                        {row.sellerName}
                        {row.sellerEmail && <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 400 }}>{row.sellerEmail}</div>}
                      </td>
                      <td style={{ padding: '12px 8px', textAlign: 'center' }}>
                        <strong>{row.salesCount}</strong> <span style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>({row.creditCount} / {row.cashCount})</span>
                      </td>
                      <td style={{ padding: '12px 8px', textAlign: 'right', fontWeight: 600 }}>{formatCurrency(row.totalSold)}</td>
                      <td style={{ padding: '12px 8px', textAlign: 'right', color: 'var(--primary-teal)', fontWeight: 600 }}>{formatCurrency(row.totalCollected)}</td>
                      <td style={{ padding: '12px 8px', textAlign: 'right', color: 'var(--primary-orange)' }}>{formatCurrency(row.totalReceivable)}</td>
                      <td style={{ padding: '12px 8px', textAlign: 'right', color: '#34d399', fontWeight: 700 }}>{formatCurrency(row.totalCommission)}</td>
                      {canSeeMargins && (
                        <td style={{ padding: '12px 8px', textAlign: 'right', fontWeight: 700, color: row.totalNetProfit >= 0 ? '#10b981' : '#f43f5e' }}>
                          {formatCurrency(row.totalNetProfit)}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: CREATE / EDIT REAL ESTATE PROJECT                            */}
      {/* ===================================================================== */}
      {projectModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '580px' }}>
            <div className="modal-header">
              <h3>{projectModal.id ? 'Editar Proyecto / Loteo' : 'Nuevo Proyecto Inmobiliario / Loteo'}</h3>
              <button className="btn-icon" onClick={() => setProjectModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmitProject}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-group">
                  <label>Nombre del Proyecto / Parcelación *</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ej: Parcelación Mirador del Valle"
                    value={projectModal.name}
                    onChange={(e) => setProjectModal((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Ubicación / Sector</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Vereda / Dirección"
                      value={projectModal.location}
                      onChange={(e) => setProjectModal((p) => ({ ...p, location: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label>Municipio / Ciudad</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Ej: Rionegro, Antioquia"
                      value={projectModal.city}
                      onChange={(e) => setProjectModal((p) => ({ ...p, city: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Área Total (m²)</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="Ej: 15000"
                      value={projectModal.totalArea}
                      onChange={(e) => setProjectModal((p) => ({ ...p, totalArea: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label>Costo de Adquisición / Terreno (COP)</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="Ej: 450000000"
                      value={projectModal.acquisitionCost}
                      onChange={(e) => setProjectModal((p) => ({ ...p, acquisitionCost: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="form-group">
                  <label>Descripción / Notas</label>
                  <textarea
                    rows="3"
                    className="form-control"
                    placeholder="Servicios públicos, vías de acceso, escrituración..."
                    value={projectModal.description}
                    onChange={(e) => setProjectModal((p) => ({ ...p, description: e.target.value }))}
                  />
                </div>

                {/* Project Images: Cover Photo & Interactive Master Plan */}
                <div className="form-row">
                  <div className="form-group">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <ImageIcon size={14} /> Foto de Portada del Proyecto
                    </label>
                    <input
                      type="file"
                      className="form-control"
                      accept="image/*"
                      onChange={(e) =>
                        handleReceiptFileUpload(
                          e.target.files?.[0],
                          (b64) => setProjectModal((p) => ({ ...p, coverImage: b64 })),
                          1400,
                          0.78
                        )
                      }
                    />
                    {projectModal.coverImage && (
                      <div style={{ position: 'relative', marginTop: '8px', height: '105px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-glass)' }}>
                        <img src={projectModal.coverImage} alt="Portada" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <button
                          type="button"
                          onClick={() => setProjectModal((p) => ({ ...p, coverImage: '' }))}
                          style={{ position: 'absolute', top: '4px', right: '4px', background: 'rgba(244,63,94,0.9)', color: '#fff', border: 'none', borderRadius: '50%', width: '22px', height: '22px', cursor: 'pointer', fontSize: '11px' }}
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="form-group">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <MapIcon size={14} /> Plano Maestro (Mapa de Lotes)
                    </label>
                    <input
                      type="file"
                      className="form-control"
                      accept="image/*"
                      onChange={(e) =>
                        handleReceiptFileUpload(
                          e.target.files?.[0],
                          (b64) => setProjectModal((p) => ({ ...p, masterPlanImage: b64 })),
                          1800,
                          0.82
                        )
                      }
                    />
                    {projectModal.masterPlanImage && (
                      <div style={{ position: 'relative', marginTop: '8px', height: '105px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-glass)' }}>
                        <img src={projectModal.masterPlanImage} alt="Plano Maestro" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <button
                          type="button"
                          onClick={() => setProjectModal((p) => ({ ...p, masterPlanImage: '' }))}
                          style={{ position: 'absolute', top: '4px', right: '4px', background: 'rgba(244,63,94,0.9)', color: '#fff', border: 'none', borderRadius: '50%', width: '22px', height: '22px', cursor: 'pointer', fontSize: '11px' }}
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setProjectModal(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Guardando...' : 'Guardar Proyecto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: CREATE / EDIT UNIT (LOT OR INDEPENDENT PROPERTY)             */}
      {/* ===================================================================== */}
      {unitModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '620px' }}>
            <div className="modal-header">
              <h3>{unitModal.id ? 'Editar Lote / Propiedad' : 'Registrar Lote o Propiedad'}</h3>
              <button className="btn-icon" onClick={() => setUnitModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmitUnit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxHeight: '72vh', overflowY: 'auto' }}>
                <div className="form-row">
                  <div className="form-group">
                    <label>¿Pertenece a un Proyecto?</label>
                    <select
                      className="form-control"
                      value={unitModal.projectId || ''}
                      onChange={(e) => setUnitModal((u) => ({ ...u, projectId: e.target.value }))}
                    >
                      <option value="">⭐ No — Propiedad / Lote Independiente</option>
                      {reProjects.map((p) => (
                        <option key={p.id} value={p.id}>📁 Proyecto: {p.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Tipo de Inmueble</label>
                    <select
                      className="form-control"
                      value={unitModal.unitType}
                      onChange={(e) => setUnitModal((u) => ({ ...u, unitType: e.target.value }))}
                    >
                      {UNIT_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.icon} {t.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Código / Número *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Ej: Lote 14 - Mz A / Casa 03"
                      value={unitModal.code}
                      onChange={(e) => setUnitModal((u) => ({ ...u, code: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Nombre / Referencia *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Ej: Lote Esquinero Vista Panorámica"
                      value={unitModal.name}
                      onChange={(e) => setUnitModal((u) => ({ ...u, name: e.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Área (m²)</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="Ej: 150"
                      value={unitModal.areaM2}
                      onChange={(e) => setUnitModal((u) => ({ ...u, areaM2: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label>Ubicación</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Dirección o sector"
                      value={unitModal.location}
                      onChange={(e) => setUnitModal((u) => ({ ...u, location: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Costo Base / Adquisición (COP)</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="Ej: 25000000"
                      value={unitModal.costPrice}
                      onChange={(e) => setUnitModal((u) => ({ ...u, costPrice: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label>Precio de Venta (COP) *</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="Ej: 45000000"
                      value={unitModal.salePrice}
                      onChange={(e) => setUnitModal((u) => ({ ...u, salePrice: e.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Comisión Vendedor (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      max="50"
                      className="form-control"
                      value={unitModal.commissionPercent}
                      onChange={(e) => setUnitModal((u) => ({ ...u, commissionPercent: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label>Estado</label>
                    <select
                      className="form-control"
                      value={unitModal.status}
                      onChange={(e) => setUnitModal((u) => ({ ...u, status: e.target.value }))}
                    >
                      <option value="available">Disponible</option>
                      <option value="reserved">Separado</option>
                      <option value="credit_active">A Crédito</option>
                      <option value="sold">Vendido 100%</option>
                    </select>
                  </div>
                </div>

                {/* Live Margin Preview */}
                {(() => {
                  const sale = Number(unitModal.salePrice) || 0;
                  const cost = Number(unitModal.costPrice) || 0;
                  const comm = Math.round((sale * (Number(unitModal.commissionPercent) || 0)) / 100);
                  const net = sale - cost - comm;
                  const pct = sale > 0 ? (net / sale) * 100 : 0;
                  return (
                    <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.28)', fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                      <span>Comisión est.: <strong>{formatCurrency(comm)}</strong></span>
                      <span>
                        Ganancia Neta est.: <strong style={{ color: net >= 0 ? '#10b981' : '#f43f5e' }}>{formatCurrency(net)} ({pct.toFixed(1)}%)</strong>
                      </span>
                    </div>
                  );
                })()}

                <div className="form-group">
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ImageIcon size={14} /> Fotos del Lote / Propiedad (puedes subir varias)
                  </label>
                  <input
                    type="file"
                    className="form-control"
                    accept="image/*"
                    multiple
                    onChange={(e) => handleMultipleUnitImages(e.target.files)}
                  />
                  {Array.isArray(unitModal.images) && unitModal.images.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
                      {unitModal.images.map((imgSrc, idx) => (
                        <div key={idx} style={{ position: 'relative', width: '82px', height: '72px', borderRadius: '8px', overflow: 'hidden', border: idx === 0 ? '2px solid #FF6D00' : '1px solid var(--border-glass)' }}>
                          <img
                            src={imgSrc}
                            alt={`Foto ${idx + 1}`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }}
                            title={idx === 0 ? 'Foto principal' : 'Clic para poner como portada'}
                            onClick={() => {
                              if (idx === 0) return;
                              setUnitModal((u) => {
                                const arr = [...(u.images || [])];
                                const [picked] = arr.splice(idx, 1);
                                return { ...u, images: [picked, ...arr] };
                              });
                            }}
                          />
                          {idx === 0 && (
                            <span style={{ position: 'absolute', bottom: '2px', left: '2px', background: '#FF6D00', color: '#fff', fontSize: '0.6rem', fontWeight: 700, padding: '1px 4px', borderRadius: '4px' }}>
                              Portada
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setUnitModal((u) => ({
                                ...u,
                                images: (u.images || []).filter((_, i) => i !== idx)
                              }))
                            }
                            style={{ position: 'absolute', top: '2px', right: '2px', background: 'rgba(244,63,94,0.9)', color: '#fff', border: 'none', borderRadius: '50%', width: '18px', height: '18px', cursor: 'pointer', fontSize: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="form-group">
                  <label>Notas / Observaciones</label>
                  <textarea
                    rows="2"
                    className="form-control"
                    placeholder="Linderos, matrícula inmobiliaria, características..."
                    value={unitModal.notes}
                    onChange={(e) => setUnitModal((u) => ({ ...u, notes: e.target.value }))}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setUnitModal(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Guardando...' : 'Guardar Unidad'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: BULK LOT GENERATOR FOR A PROJECT                             */}
      {/* ===================================================================== */}
      {bulkUnitsModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '560px' }}>
            <div className="modal-header">
              <h3>Generar Lotes en Serie — {bulkUnitsModal.projectName}</h3>
              <button className="btn-icon" onClick={() => setBulkUnitsModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmitBulkUnits}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Prefijo</label>
                    <input
                      type="text"
                      className="form-control"
                      value={bulkUnitsModal.prefix}
                      onChange={(e) => setBulkUnitsModal((b) => ({ ...b, prefix: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Número Inicial</label>
                    <input
                      type="number"
                      min="1"
                      className="form-control"
                      value={bulkUnitsModal.startNumber}
                      onChange={(e) => setBulkUnitsModal((b) => ({ ...b, startNumber: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Cantidad a crear</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      className="form-control"
                      value={bulkUnitsModal.count}
                      onChange={(e) => setBulkUnitsModal((b) => ({ ...b, count: e.target.value }))}
                      required
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Área base (m²)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={bulkUnitsModal.areaM2}
                      onChange={(e) => setBulkUnitsModal((b) => ({ ...b, areaM2: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label>Comisión (%)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="form-control"
                      value={bulkUnitsModal.commissionPercent}
                      onChange={(e) => setBulkUnitsModal((b) => ({ ...b, commissionPercent: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Costo Base c/lote (COP)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={bulkUnitsModal.costPrice}
                      onChange={(e) => setBulkUnitsModal((b) => ({ ...b, costPrice: e.target.value }))}
                    />
                  </div>
                  <div className="form-group">
                    <label>Precio Venta c/lote (COP)</label>
                    <input
                      type="number"
                      className="form-control"
                      value={bulkUnitsModal.salePrice}
                      onChange={(e) => setBulkUnitsModal((b) => ({ ...b, salePrice: e.target.value }))}
                    />
                  </div>
                </div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Se crearán <strong>{bulkUnitsModal.count}</strong> unidades desde <strong>{bulkUnitsModal.prefix} {bulkUnitsModal.startNumber}</strong> hasta{' '}
                  <strong>{bulkUnitsModal.prefix} {(parseInt(bulkUnitsModal.startNumber, 10) || 1) + (parseInt(bulkUnitsModal.count, 10) || 1) - 1}</strong>. Luego podrás editar el precio o área de cada lote individualmente.
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setBulkUnitsModal(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Creando...' : `Crear ${bulkUnitsModal.count} Lotes`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: REGISTER SALE (CASH OR CREDIT IN CORTES)                     */}
      {/* ===================================================================== */}
      {saleModalUnit && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '820px' }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>Registrar Venta / Financiación en Cortes</h3>
                <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                  {saleModalUnit.code} — {saleModalUnit.name} ({saleModalUnit.projectName || 'Independiente'})
                </span>
              </div>
              <button className="btn-icon" onClick={() => setSaleModalUnit(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleConfirmSale}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxHeight: '74vh', overflowY: 'auto' }}>
                {/* Buyer Details */}
                <div style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '14px' }}>
                  <h4 style={{ margin: '0 0 10px', color: 'var(--primary-cyan)', fontSize: '0.92rem' }}>1. Datos del Comprador</h4>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Nombre Completo *</label>
                      <input type="text" className="form-control" value={saleForm.buyerName} onChange={(e) => setSaleForm((f) => ({ ...f, buyerName: e.target.value }))} required />
                    </div>
                    <div className="form-group">
                      <label>Cédula / NIT</label>
                      <input type="text" className="form-control" value={saleForm.buyerDocument} onChange={(e) => setSaleForm((f) => ({ ...f, buyerDocument: e.target.value }))} />
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Teléfono / WhatsApp</label>
                      <input type="text" className="form-control" value={saleForm.buyerPhone} onChange={(e) => setSaleForm((f) => ({ ...f, buyerPhone: e.target.value }))} />
                    </div>
                    <div className="form-group">
                      <label>Correo Electrónico</label>
                      <input type="email" className="form-control" value={saleForm.buyerEmail} onChange={(e) => setSaleForm((f) => ({ ...f, buyerEmail: e.target.value }))} />
                    </div>
                  </div>
                </div>

                {/* Seller & Price */}
                <div style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '14px' }}>
                  <h4 style={{ margin: '0 0 10px', color: 'var(--primary-cyan)', fontSize: '0.92rem' }}>2. Vendedor, Precio y Margen</h4>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Vendedor Responsable *</label>
                      {isSeller ? (
                        <input type="text" className="form-control" value={saleForm.sellerName} disabled />
                      ) : (
                        <select
                          className="form-control"
                          value={saleForm.sellerName}
                          onChange={(e) => {
                            const val = e.target.value;
                            const found = allSellersOptions.find((s) => s.name === val);
                            setSaleForm((f) => ({ ...f, sellerName: val, sellerEmail: found?.email || '' }));
                          }}
                        >
                          <option value="">-- Seleccionar vendedor --</option>
                          {allSellersOptions.map((s) => (
                            <option key={s.name} value={s.name}>{s.name}</option>
                          ))}
                          <option value="__custom__">➕ Escribir otro vendedor...</option>
                        </select>
                      )}
                      {saleForm.sellerName === '__custom__' && (
                        <input
                          type="text"
                          className="form-control"
                          style={{ marginTop: '6px' }}
                          placeholder="Nombre del vendedor externo o asesor"
                          value={saleForm.customSellerName}
                          onChange={(e) => setSaleForm((f) => ({ ...f, customSellerName: e.target.value }))}
                          required
                        />
                      )}
                    </div>

                    <div className="form-group">
                      <label>Precio Final de Venta (COP) *</label>
                      <input
                        type="number"
                        className="form-control"
                        value={saleForm.salePrice}
                        onChange={(e) => updateSaleFormAndSchedule({ salePrice: e.target.value })}
                        required
                      />
                    </div>

                    <div className="form-group">
                      <label>Comisión (%)</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        max="50"
                        className="form-control"
                        value={saleForm.commissionPercent}
                        onChange={(e) => setSaleForm((f) => ({ ...f, commissionPercent: e.target.value }))}
                      />
                    </div>
                  </div>

                  {saleModalMetrics && (
                    <div style={{ marginTop: '10px', padding: '12px 14px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', fontSize: '0.84rem' }}>
                      <span>Comisión Vendedor: <strong style={{ color: '#34d399' }}>{formatCurrency(saleModalMetrics.commissionAmount)}</strong></span>
                      {canSeeMargins && (
                        <>
                          <span>Costo Base: <strong>{formatCurrency(saleModalMetrics.costPrice)}</strong></span>
                          <span>
                            Ganancia Neta Empresa:{' '}
                            <strong style={{ color: saleModalMetrics.netProfit >= 0 ? '#10b981' : '#f43f5e' }}>
                              {formatCurrency(saleModalMetrics.netProfit)} ({saleModalMetrics.marginPct.toFixed(1)}%)
                            </strong>
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Payment Mode & Credit Financing */}
                <div style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '14px' }}>
                  <h4 style={{ margin: '0 0 10px', color: 'var(--primary-cyan)', fontSize: '0.92rem' }}>3. Modalidad de Pago y Financiación en Cortes</h4>

                  <div style={{ display: 'flex', gap: '10px', marginBottom: '14px' }}>
                    <button
                      type="button"
                      className={`btn ${saleForm.paymentMode === 'credit' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1 }}
                      onClick={() => updateSaleFormAndSchedule({ paymentMode: 'credit' })}
                    >
                      💳 A Crédito (Cuota Inicial + Cortes)
                    </button>
                    <button
                      type="button"
                      className={`btn ${saleForm.paymentMode === 'cash' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1 }}
                      onClick={() => updateSaleFormAndSchedule({ paymentMode: 'cash' })}
                    >
                      💵 Pago de Contado (100%)
                    </button>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label>Fecha de Venta / Cuota Inicial</label>
                      <input
                        type="date"
                        className="form-control"
                        value={saleForm.startDate}
                        onChange={(e) => updateSaleFormAndSchedule({ startDate: e.target.value })}
                      />
                    </div>

                    {saleForm.paymentMode === 'credit' && (
                      <>
                        <div className="form-group">
                          <label>Cuota Inicial (COP)</label>
                          <input
                            type="number"
                            min="0"
                            className="form-control"
                            value={saleForm.downPayment}
                            onChange={(e) => updateSaleFormAndSchedule({ downPayment: e.target.value })}
                          />
                        </div>
                        <div className="form-group">
                          <label>Número de Cortes</label>
                          <input
                            type="number"
                            min="1"
                            max="120"
                            className="form-control"
                            value={saleForm.installmentsCount}
                            onChange={(e) => updateSaleFormAndSchedule({ installmentsCount: e.target.value })}
                          />
                        </div>
                      </>
                    )}
                  </div>

                  {saleForm.paymentMode === 'credit' && (
                    <div className="form-row" style={{ marginTop: '10px' }}>
                      <div className="form-group">
                        <label>Frecuencia de Cortes</label>
                        <select
                          className="form-control"
                          value={saleForm.frequency}
                          onChange={(e) => updateSaleFormAndSchedule({ frequency: e.target.value })}
                        >
                          <option value="monthly">Mensual</option>
                          <option value="biweekly">Quincenal (cada 15 días)</option>
                          <option value="custom">Personalizado (editar fechas abajo)</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label>Fecha Primer Corte</label>
                        <input
                          type="date"
                          className="form-control"
                          value={saleForm.firstCorteDate}
                          onChange={(e) => updateSaleFormAndSchedule({ firstCorteDate: e.target.value })}
                        />
                      </div>
                      <div className="form-group">
                        <label>Interés de Financiación</label>
                        <select
                          className="form-control"
                          value={saleForm.interestType}
                          onChange={(e) => updateSaleFormAndSchedule({ interestType: e.target.value })}
                        >
                          <option value="none">Sin interés (0%)</option>
                          <option value="monthly">Interés mensual (%)</option>
                          <option value="flat">Interés fijo total (%)</option>
                        </select>
                      </div>
                      {saleForm.interestType !== 'none' && (
                        <div className="form-group">
                          <label>Tasa (%)</label>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            className="form-control"
                            value={saleForm.interestRate}
                            onChange={(e) => updateSaleFormAndSchedule({ interestRate: e.target.value })}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Initial payment checkbox -> Sync to Caja */}
                  <div style={{ marginTop: '14px', padding: '12px', borderRadius: '10px', background: 'rgba(6, 182, 212, 0.06)', border: '1px solid rgba(6, 182, 212, 0.25)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '0.88rem' }}>
                      <input
                        type="checkbox"
                        checked={saleForm.downPaymentPaidNow}
                        onChange={(e) => setSaleForm((f) => ({ ...f, downPaymentPaidNow: e.target.checked }))}
                      />
                      {saleForm.paymentMode === 'cash'
                        ? 'Registrar pago total recibido hoy (ingresa automáticamente al Libro de Caja y Chequera)'
                        : 'Registrar Cuota Inicial recibida hoy (ingresa automáticamente al Libro de Caja y Chequera)'}
                    </label>

                    {saleForm.downPaymentPaidNow && (
                      <div className="form-row" style={{ marginTop: '10px' }}>
                        <div className="form-group">
                          <label>Método de Pago</label>
                          <select
                            className="form-control"
                            value={saleForm.downPaymentMethod}
                            onChange={(e) => setSaleForm((f) => ({ ...f, downPaymentMethod: e.target.value }))}
                          >
                            <option value="Transferencia">Transferencia Bancaria</option>
                            <option value="Efectivo">Efectivo</option>
                            <option value="Consignación">Consignación</option>
                            <option value="Cheque">Cheque</option>
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Chequera / Caja Destino</label>
                          <select
                            className="form-control"
                            value={saleForm.downPaymentChequera}
                            onChange={(e) => setSaleForm((f) => ({ ...f, downPaymentChequera: e.target.value }))}
                          >
                            {chequerasList.map((ch) => (
                              <option key={ch} value={ch}>🏦 {ch}</option>
                            ))}
                          </select>
                        </div>
                        <div className="form-group">
                          <label>Comprobante (Opcional)</label>
                          <input
                            type="file"
                            className="form-control"
                            accept="image/*,application/pdf"
                            onChange={(e) => handleReceiptFileUpload(e.target.files?.[0], (b64) => setSaleForm((f) => ({ ...f, downPaymentReceipt: b64 })))}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Editable Schedule of Cortes */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <h4 style={{ margin: 0, color: 'var(--primary-cyan)', fontSize: '0.92rem' }}>
                      4. Plan de Cortes ({saleForm.customCortes.length}) — Editable
                    </h4>
                    <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                      Total a Pagar: <span style={{ color: 'var(--primary-teal)' }}>{formatCurrency(saleModalMetrics?.totalCortes || 0)}</span>
                    </span>
                  </div>
                  <div style={{ maxHeight: '210px', overflowY: 'auto', border: '1px solid var(--border-glass)', borderRadius: '10px', padding: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {saleForm.customCortes.map((corte, idx) => (
                      <div key={corte.id} style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: '8px', alignItems: 'center' }}>
                        <input
                          type="text"
                          className="form-control"
                          style={{ padding: '6px 8px', fontSize: '0.82rem' }}
                          value={corte.label}
                          onChange={(e) =>
                            setSaleForm((f) => ({
                              ...f,
                              customCortes: f.customCortes.map((it, i) => (i === idx ? { ...it, label: e.target.value } : it))
                            }))
                          }
                        />
                        <input
                          type="date"
                          className="form-control"
                          style={{ padding: '6px 8px', fontSize: '0.82rem' }}
                          value={corte.dueDate}
                          onChange={(e) =>
                            setSaleForm((f) => ({
                              ...f,
                              customCortes: f.customCortes.map((it, i) => (i === idx ? { ...it, dueDate: e.target.value } : it))
                            }))
                          }
                        />
                        <input
                          type="number"
                          className="form-control"
                          style={{ padding: '6px 8px', fontSize: '0.82rem' }}
                          value={corte.amount}
                          onChange={(e) =>
                            setSaleForm((f) => ({
                              ...f,
                              customCortes: f.customCortes.map((it, i) => (i === idx ? { ...it, amount: Number(e.target.value) || 0 } : it))
                            }))
                          }
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setSaleModalUnit(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Registrando venta...' : 'Confirmar Venta y Plan de Cortes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: MANAGE ACTIVE SALE CREDITS, CORTES & PAYMENTS                */}
      {/* ===================================================================== */}
      {activeSale && (() => {
        const st = getSaleStats(activeSale);
        const todayStr = new Date().toISOString().split('T')[0];

        return (
          <div className="modal-overlay">
            <div className="modal-content" style={{ maxWidth: '880px' }}>
              <div className="modal-header">
                <div>
                  <h3 style={{ margin: 0 }}>
                    Plan de Cortes y Abonos — {activeSale.unitCode} ({activeSale.unitName})
                  </h3>
                  <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                    Comprador: <strong>{activeSale.buyerName}</strong> {activeSale.buyerPhone ? `· Tel: ${activeSale.buyerPhone}` : ''} · Vendedor: <strong>{activeSale.sellerName}</strong>
                  </span>
                </div>
                <button className="btn-icon" onClick={() => setActiveSaleId(null)}><X size={18} /></button>
              </div>

              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '18px', maxHeight: '76vh', overflowY: 'auto' }}>
                {/* Summary Strip */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '10px', padding: '14px', borderRadius: '12px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-glass)' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Total Contrato</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>{formatCurrency(st.totalContract)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Total Abonado</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--primary-teal)' }}>{formatCurrency(st.totalPaid)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Saldo Pendiente</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 800, color: st.remaining > 0 ? 'var(--primary-orange)' : '#10b981' }}>{formatCurrency(st.remaining)}</div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Comisión ({activeSale.commissionPercent}%)</div>
                    <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#34d399' }}>{formatCurrency(st.commission)}</div>
                  </div>
                  {canSeeMargins && (
                    <div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Ganancia Neta</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: st.netProfit >= 0 ? '#10b981' : '#f43f5e' }}>
                        {formatCurrency(st.netProfit)} ({st.marginPct.toFixed(1)}%)
                      </div>
                    </div>
                  )}
                </div>

                {/* Add Extra Corte button */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <h4 style={{ margin: 0, fontSize: '0.96rem' }}>Cronograma de Cortes ({(activeSale.installments || []).length})</h4>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {canManageInventory && (
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                        onClick={() =>
                          setAddCorteModal({
                            saleId: activeSale.id,
                            label: `Corte Adicional #${(activeSale.installments || []).length + 1}`,
                            dueDate: new Date().toISOString().split('T')[0],
                            amount: ''
                          })
                        }
                      >
                        <Plus size={14} /> Agregar Corte
                      </button>
                    )}
                    {isAdmin && activeSale.status !== 'cancelled' && (
                      <button
                        className="btn btn-danger"
                        style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                        onClick={() => handleCancelSale(activeSale)}
                      >
                        Anular Venta y Liberar Lote
                      </button>
                    )}
                  </div>
                </div>

                {/* Cortes List */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {(activeSale.installments || []).map((corte) => {
                    const paid = getCortePaid(corte);
                    const rem = Math.max(0, (Number(corte.amount) || 0) - paid);
                    const isPaid = rem === 0 && (Number(corte.amount) || 0) > 0;
                    const isOverdue = !isPaid && corte.dueDate && corte.dueDate < todayStr;
                    const payments = Array.isArray(corte.payments) ? corte.payments : [];

                    return (
                      <div
                        key={corte.id}
                        style={{
                          padding: '14px 16px',
                          borderRadius: '10px',
                          background: isPaid ? 'rgba(16, 185, 129, 0.05)' : isOverdue ? 'rgba(244, 63, 94, 0.06)' : 'rgba(255, 255, 255, 0.02)',
                          border: isPaid ? '1px solid rgba(16, 185, 129, 0.25)' : isOverdue ? '1px solid rgba(244, 63, 94, 0.35)' : '1px solid var(--border-glass)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <strong style={{ fontSize: '0.95rem' }}>{corte.label}</strong>
                              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                <Calendar size={12} /> Vence: {corte.dueDate || 'Sin fecha'}
                              </span>
                              {isPaid ? (
                                <span className="badge" style={{ background: 'rgba(16,185,129,0.16)', color: '#10b981' }}>✓ Pagado</span>
                              ) : isOverdue ? (
                                <span className="badge" style={{ background: 'rgba(244,63,94,0.18)', color: '#f43f5e' }}>⚠️ Vencido</span>
                              ) : paid > 0 ? (
                                <span className="badge" style={{ background: 'rgba(245,158,11,0.16)', color: '#f59e0b' }}>Parcial</span>
                              ) : (
                                <span className="badge" style={{ background: 'rgba(148,163,184,0.14)', color: 'var(--text-secondary)' }}>Pendiente</span>
                              )}
                            </div>
                            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '4px', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                              <span>Cuota: <strong>{formatCurrency(corte.amount)}</strong></span>
                              <span>Abonado: <strong style={{ color: 'var(--primary-teal)' }}>{formatCurrency(paid)}</strong></span>
                              <span>Saldo: <strong style={{ color: rem > 0 ? 'var(--primary-orange)' : '#10b981' }}>{formatCurrency(rem)}</strong></span>
                            </div>
                          </div>

                          {rem > 0 && canSellAndCollect && (
                            <button
                              className="btn btn-primary"
                              style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                              onClick={() => {
                                setPayForm((prev) => ({ ...prev, amount: String(rem), notes: '', receiptBase64: '' }));
                                setPaymentModal({
                                  saleId: activeSale.id,
                                  corteId: corte.id,
                                  corteLabel: corte.label,
                                  maxAmount: rem
                                });
                              }}
                            >
                              + Registrar Abono
                            </button>
                          )}
                        </div>

                        {/* Payment History inside this Corte */}
                        {payments.length > 0 && (
                          <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px dashed var(--border-glass)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {payments.map((p) => (
                              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '0.8rem', padding: '6px 10px', borderRadius: '8px', background: 'rgba(0,0,0,0.12)' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                  <strong style={{ color: 'var(--primary-teal)' }}>{formatCurrency(p.amount)}</strong>
                                  <span>{p.date}</span>
                                  <span style={{ color: 'var(--text-secondary)' }}>{p.method}</span>
                                  <span style={{ color: '#60a5fa', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                                    <Landmark size={11} /> {p.chequera || 'Caja General'}
                                  </span>
                                  {p.notes && <span style={{ color: 'var(--text-muted)' }}>· {p.notes}</span>}
                                </div>
                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{ padding: '3px 8px', fontSize: '0.74rem' }}
                                    onClick={() => handlePrintPaymentReceipt(activeSale, corte, p)}
                                  >
                                    <Printer size={12} /> Recibo
                                  </button>
                                  {p.receiptBase64 && (
                                    <button
                                      type="button"
                                      className="btn btn-secondary"
                                      style={{ padding: '3px 8px', fontSize: '0.74rem', color: 'var(--primary-cyan)' }}
                                      onClick={() => setPreviewReceipt({ title: `Comprobante ${corte.label} - ${p.date}`, src: p.receiptBase64 })}
                                    >
                                      <Eye size={12} /> Ver
                                    </button>
                                  )}
                                  {canManageInventory && (
                                    <button
                                      type="button"
                                      className="btn-icon"
                                      style={{ color: 'var(--primary-red)', padding: '3px' }}
                                      title="Eliminar abono"
                                      onClick={() => handleDeleteCortePayment(activeSale, corte.id, p.id)}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="modal-footer">
                <button className="btn btn-secondary" onClick={() => setActiveSaleId(null)}>Cerrar</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* MODAL 6: REGISTER PAYMENT / ABONO ON A CORTE                          */}
      {/* ===================================================================== */}
      {paymentModal && (
        <div className="modal-overlay" style={{ zIndex: 1300 }}>
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>Registrar Abono — {paymentModal.corteLabel}</h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Saldo pendiente del corte: <strong>{formatCurrency(paymentModal.maxAmount)}</strong> (entra automáticamente al Libro de Caja)
                </span>
              </div>
              <button className="btn-icon" onClick={() => setPaymentModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmitCortePayment}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Monto del Abono (COP) *</label>
                    <input
                      type="number"
                      min="1"
                      className="form-control"
                      value={payForm.amount}
                      onChange={(e) => setPayForm((p) => ({ ...p, amount: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Fecha del Pago *</label>
                    <input
                      type="date"
                      className="form-control"
                      value={payForm.date}
                      onChange={(e) => setPayForm((p) => ({ ...p, date: e.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Método de Pago</label>
                    <select className="form-control" value={payForm.method} onChange={(e) => setPayForm((p) => ({ ...p, method: e.target.value }))}>
                      <option value="Transferencia">Transferencia</option>
                      <option value="Efectivo">Efectivo</option>
                      <option value="Consignación">Consignación</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Chequera / Caja *</label>
                    {showNewChequeraInput ? (
                      <div style={{ display: 'flex', gap: '6px' }}>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Ej: Bancolombia Inmobiliaria"
                          value={newChequeraName}
                          onChange={(e) => setNewChequeraName(e.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                          onClick={() => {
                            if (newChequeraName.trim()) {
                              const updated = saveNewChequera(newChequeraName.trim());
                              setChequerasList(updated);
                              setPayForm((p) => ({ ...p, chequera: newChequeraName.trim() }));
                              setNewChequeraName('');
                              setShowNewChequeraInput(false);
                            }
                          }}
                        >
                          OK
                        </button>
                      </div>
                    ) : (
                      <select
                        className="form-control"
                        value={payForm.chequera}
                        onChange={(e) => {
                          if (e.target.value === '__new__') setShowNewChequeraInput(true);
                          else setPayForm((p) => ({ ...p, chequera: e.target.value }));
                        }}
                      >
                        {chequerasList.map((ch) => (
                          <option key={ch} value={ch}>🏦 {ch}</option>
                        ))}
                        <option value="__new__">➕ Agregar nueva chequera / caja...</option>
                      </select>
                    )}
                  </div>
                </div>

                <div className="form-group">
                  <label>Comprobante de Pago (Imagen o PDF)</label>
                  <input
                    type="file"
                    className="form-control"
                    accept="image/*,application/pdf"
                    onChange={(e) => handleReceiptFileUpload(e.target.files?.[0], (b64) => setPayForm((p) => ({ ...p, receiptBase64: b64 })))}
                  />
                  {payForm.receiptBase64 && (
                    <div style={{ fontSize: '0.78rem', color: '#10b981', marginTop: '4px' }}>✓ Comprobante cargado listo para guardar</div>
                  )}
                </div>

                <div className="form-group">
                  <label>Observación (Opcional)</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ej: Transferencia Nequi ref #4521"
                    value={payForm.notes}
                    onChange={(e) => setPayForm((p) => ({ ...p, notes: e.target.value }))}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setPaymentModal(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Registrando...' : 'Guardar Abono y Enviar a Caja'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 7: ADD EXTRA CUSTOM CORTE                                       */}
      {/* ===================================================================== */}
      {addCorteModal && (
        <div className="modal-overlay" style={{ zIndex: 1300 }}>
          <div className="modal-content" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <h3>Agregar Corte Adicional</h3>
              <button className="btn-icon" onClick={() => setAddCorteModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmitAddCorte}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-group">
                  <label>Descripción del Corte</label>
                  <input
                    type="text"
                    className="form-control"
                    value={addCorteModal.label}
                    onChange={(e) => setAddCorteModal((m) => ({ ...m, label: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Fecha de Vencimiento</label>
                    <input
                      type="date"
                      className="form-control"
                      value={addCorteModal.dueDate}
                      onChange={(e) => setAddCorteModal((m) => ({ ...m, dueDate: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Monto (COP)</label>
                    <input
                      type="number"
                      min="1"
                      className="form-control"
                      value={addCorteModal.amount}
                      onChange={(e) => setAddCorteModal((m) => ({ ...m, amount: e.target.value }))}
                      required
                    />
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setAddCorteModal(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>Agregar Corte</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 8: RECEIPT PREVIEW                                              */}
      {/* ===================================================================== */}
      {previewReceipt && (
        <div className="modal-overlay" style={{ zIndex: 1400 }}>
          <div className="modal-content" style={{ maxWidth: '720px' }}>
            <div className="modal-header">
              <h3>{previewReceipt.title}</h3>
              <button className="btn-icon" onClick={() => setPreviewReceipt(null)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center', maxHeight: '75vh', overflowY: 'auto' }}>
              {previewReceipt.src.startsWith('data:application/pdf') || previewReceipt.src.toLowerCase().endsWith('.pdf') ? (
                <iframe src={previewReceipt.src} title="Comprobante PDF" style={{ width: '100%', height: '65vh', border: 'none', borderRadius: '8px' }} />
              ) : (
                <img src={previewReceipt.src} alt="Comprobante" style={{ maxWidth: '100%', maxHeight: '68vh', borderRadius: '8px' }} />
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 9: PHOTO GALLERY LIGHTBOX FOR UNITS / PROPERTIES                */}
      {/* ===================================================================== */}
      {galleryModal && galleryModal.images && galleryModal.images.length > 0 && (
        <div className="modal-overlay" style={{ zIndex: 1450 }} onClick={() => setGalleryModal(null)}>
          <div className="modal-content" style={{ maxWidth: '820px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>{galleryModal.title}</h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Foto {galleryModal.index + 1} de {galleryModal.images.length}
                </span>
              </div>
              <button className="btn-icon" onClick={() => setGalleryModal(null)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center', position: 'relative' }}>
              <img
                src={galleryModal.images[galleryModal.index]}
                alt={galleryModal.title}
                style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: '10px', objectFit: 'contain' }}
              />
              {galleryModal.images.length > 1 && (
                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', marginTop: '14px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      setGalleryModal((g) => ({
                        ...g,
                        index: (g.index - 1 + g.images.length) % g.images.length
                      }))
                    }
                  >
                    <ChevronLeft size={16} /> Anterior
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      setGalleryModal((g) => ({
                        ...g,
                        index: (g.index + 1) % g.images.length
                      }))
                    }
                  >
                    Siguiente <ChevronRight size={16} />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 10: FULLSCREEN INTERACTIVE MASTER PLAN MAP                      */}
      {/* ===================================================================== */}
      {fullScreenMap && selectedProject && selectedProject.masterPlanImage && (() => {
        const projectAllUnits = reUnits.filter((u) => u.projectId === selectedProject.id);
        const placedUnits = projectAllUnits.filter((u) => u.mapX !== null && u.mapX !== undefined && u.mapY !== null && u.mapY !== undefined);
        const selectedMapUnit = selectedMapUnitId ? projectAllUnits.find((u) => u.id === selectedMapUnitId) : null;
        const selectedMapSale = selectedMapUnit ? reSales.find((s) => s.unitId === selectedMapUnit.id && s.status !== 'cancelled') : null;

        return (
          <div className="modal-overlay" style={{ zIndex: 1450 }}>
            <div className="modal-content" style={{ maxWidth: '94vw', width: '94vw', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
              <div className="modal-header">
                <div>
                  <h3 style={{ margin: 0 }}>Plano Interactivo — {selectedProject.name}</h3>
                  <div style={{ display: 'flex', gap: '12px', fontSize: '0.78rem', marginTop: '4px', flexWrap: 'wrap' }}>
                    <span style={{ color: '#10b981', fontWeight: 700 }}>● {projectAllUnits.filter((u) => u.status === 'available').length} Disponibles</span>
                    <span style={{ color: '#f59e0b', fontWeight: 700 }}>● {projectAllUnits.filter((u) => u.status === 'reserved').length} Separados</span>
                    <span style={{ color: 'var(--primary-cyan)', fontWeight: 700 }}>● {projectAllUnits.filter((u) => u.status === 'credit_active').length} A Crédito</span>
                    <span style={{ color: '#a78bfa', fontWeight: 700 }}>● {projectAllUnits.filter((u) => u.status === 'sold').length} Vendidos</span>
                  </div>
                </div>
                <button className="btn-icon" onClick={() => setFullScreenMap(false)}><X size={18} /></button>
              </div>
              <div className="modal-body" style={{ overflowY: 'auto', flex: 1 }}>
                <div style={{ width: '100%', background: 'rgba(0,0,0,0.3)', borderRadius: '10px', overflow: 'hidden', textAlign: 'center' }}>
                  <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
                    <img
                      src={selectedProject.masterPlanImage}
                      alt={selectedProject.name}
                      style={{ maxWidth: '100%', maxHeight: '72vh', width: 'auto', height: 'auto', display: 'block' }}
                    />
                    {placedUnits.map((u) => {
                      const pin = getPinStyleByStatus(u.status);
                      const isSel = selectedMapUnitId === u.id;
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => setSelectedMapUnitId(isSel ? null : u.id)}
                          title={`${u.code} (${pin.label}) — ${formatCurrency(u.salePrice)}`}
                          style={{
                            position: 'absolute',
                            left: `${u.mapX}%`,
                            top: `${u.mapY}%`,
                            transform: `translate(-50%, -50%) scale(${isSel ? 1.2 : 1})`,
                            background: pin.bg,
                            color: '#ffffff',
                            border: `2px solid ${pin.border}`,
                            boxShadow: isSel ? '0 0 0 5px rgba(255,109,0,0.55)' : pin.glow,
                            borderRadius: '999px',
                            padding: '4px 10px',
                            fontSize: '0.78rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                            zIndex: isSel ? 20 : 10
                          }}
                        >
                          {u.code}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {selectedMapUnit && (
                  <div style={{ marginTop: '12px', padding: '14px 16px', borderRadius: '10px', background: 'rgba(15,23,42,0.9)', color: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                    <div>
                      <strong style={{ color: '#FF6D00', fontSize: '1rem' }}>{selectedMapUnit.code}</strong> · <strong>{selectedMapUnit.name}</strong>{' '}
                      {getUnitStatusBadge(selectedMapUnit.status)}
                      <div style={{ fontSize: '0.85rem', color: '#cbd5e1', marginTop: '4px' }}>
                        Precio: <strong style={{ color: '#38bdf8' }}>{formatCurrency(selectedMapUnit.salePrice)}</strong>
                        {selectedMapUnit.areaM2 > 0 ? ` · Área: ${selectedMapUnit.areaM2} m²` : ''}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      {(selectedMapUnit.status === 'available' || selectedMapUnit.status === 'reserved') && canSellAndCollect ? (
                        <button
                          className="btn btn-primary"
                          onClick={() => {
                            setFullScreenMap(false);
                            openSaleModalForUnit(selectedMapUnit);
                          }}
                        >
                          Vender / Financiar
                        </button>
                      ) : selectedMapSale ? (
                        <button
                          className="btn btn-secondary"
                          onClick={() => {
                            setFullScreenMap(false);
                            setActiveSaleId(selectedMapSale.id);
                          }}
                        >
                          Ver Crédito / Cortes
                        </button>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
