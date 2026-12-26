import React, { useState, useEffect } from 'react';
import { 
  ArrowLeft, Edit3, MapPin, Calendar, User, Phone, Mail, 
  DollarSign, CheckSquare, FileText, Image as ImageIcon, Camera, 
  TrendingUp, Plus, Trash2, Eye, Download, CheckCircle, Clock, X, Printer,
  Receipt, Search, ChevronDown, ChevronUp, CreditCard, Calculator, FolderOpen, Info, Loader2, ExternalLink, Upload,
  Link2, Check, Landmark, RefreshCw
} from 'lucide-react';
import { 
  getChequerasList, 
  saveNewChequera, 
  extractChequera, 
  cleanPurchaseDescription 
} from '../utils/chequeras';
import { 
  getDocumentsForProject, 
  getProgressLogsForProject, 
  saveProgressLog, 
  deleteProgressLog,
  deleteItem,
  saveItem
} from '../db/supabase';
import ScannerModal from './ScannerModal';
import ReceiptModal from './ReceiptModal';
import ProjectForm from './ProjectForm';
import ExpenseReceiptModal from './ExpenseReceiptModal';
import { getCachedData, setCachedData } from '../db/storage';

const generateDefaultPhases = (startDateStr, endDateStr) => {
  const phaseNames = ['Obra Gris', 'Obra Blanca', 'Terminados'];
  const phases = [];
  const now = new Date().getTime();
  
  if (startDateStr && endDateStr) {
    const start = new Date(startDateStr);
    const end = new Date(endDateStr);
    if (end > start) {
      const durationMs = end - start;
      const stepMs = durationMs / phaseNames.length;
      
      for (let i = 0; i < phaseNames.length; i++) {
        const pStart = new Date(start.getTime() + (stepMs * i));
        const pEnd = new Date(start.getTime() + (stepMs * (i + 1)));
        phases.push({
          id: `phase_${i}_${now}`,
          name: phaseNames[i],
          startDate: pStart.toISOString().split('T')[0],
          endDate: pEnd.toISOString().split('T')[0],
          progress: 0
        });
      }
      return phases;
    }
  }
  
  for (let i = 0; i < phaseNames.length; i++) {
    phases.push({
      id: `phase_${i}_${now}`,
      name: phaseNames[i],
      startDate: startDateStr || '',
      endDate: endDateStr || '',
      progress: 0
    });
  }
  return phases;
};
// Client-side image compression helper
const compressImage = (base64Str, maxWidth = 1200, maxHeight = 1200, quality = 0.7) => {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;

      if (width > height) {
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
      } else {
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
      }

      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      resolve(base64Str);
    };
  });
};

const getDocTypeBadge = (type) => {
  switch (type) {
    case 'contract':
      return { label: 'Contrato Cliente', bg: 'rgba(99,102,241,0.15)', color: '#a5b4fc' };
    case 'provider_contract':
      return { label: 'Contrato Proveedor', bg: 'rgba(168,85,247,0.15)', color: '#d8b4fe' };
    case 'insurance':
      return { label: 'Seguro / Póliza', bg: 'rgba(244,63,94,0.15)', color: '#fda4af' };
    case 'payment_receipt':
      return { label: 'Comprobante Pago', bg: 'rgba(16,185,129,0.15)', color: '#6ee7b7' };
    case 'blueprint':
      return { label: 'Plano / Diseño', bg: 'rgba(6,182,212,0.15)', color: '#67e8f9' };
    case 'permit':
      return { label: 'Licencia / Permiso', bg: 'rgba(245,158,11,0.15)', color: '#fde047' };
    default:
      return { label: 'Documento', bg: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)' };
  }
};

// Helper to recalculate physical progress and status dynamically based on activities/phases
export const calculateProjectProgressAndStatus = (project, updatedPhases = null, explicitStatus = null) => {
  const phases = updatedPhases || project.phases || [];
  let calculatedProgress = project.progress || 0;
  
  if (phases.length > 0) {
    const totalPhaseProgress = phases.reduce((acc, p) => acc + (Number(p.progress) || 0), 0);
    calculatedProgress = Math.round(totalPhaseProgress / phases.length);
  }

  let nextStatus = explicitStatus || project.status || 'planning';
  
  // Auto-sync status with progress unless explicitly locked
  if (!explicitStatus) {
    if (calculatedProgress === 100) {
      nextStatus = 'completed';
    } else if (calculatedProgress > 0) {
      nextStatus = 'active';
    } else if (project.status === 'completed' && calculatedProgress < 100) {
      nextStatus = 'active';
    }
  }

  return {
    progress: Math.max(0, Math.min(100, calculatedProgress)),
    status: nextStatus
  };
};

export default function ProjectDetail({ 
  project, 
  onBack, 
  onUpdate, 
  logGlobalTransaction, 
  userRole, 
  transactions = [], 
  personnel = [],
  currentSubTab = 'general',
  onSubTabChange,
  isEditing = false,
  onEditChange
}) {
  const [activeTab, setActiveTab] = useState(currentSubTab || 'general');
  const [copiedLink, setCopiedLink] = useState(false);
  const [documents, setDocuments] = useState([]);
  const [progressLogs, setProgressLogs] = useState([]);
  const [activeViewDocument, setActiveViewDocument] = useState(null);
  const [isEditingDoc, setIsEditingDoc] = useState(false);
  const [editingDocData, setEditingDocData] = useState({ name: '', type: '', fileBase64: '' });

  const isDesign = userRole === 'disign' || userRole === 'design';

  // Sync external subTab changes (e.g. from browser back/forward or direct URL)
  useEffect(() => {
    if (currentSubTab && currentSubTab !== activeTab) {
      setActiveTab(currentSubTab);
    }
  }, [currentSubTab]);

  // Sync external isEditing state (e.g. from URL ?modo=editar)
  useEffect(() => {
    if (typeof isEditing === 'boolean' && isEditing !== showEditProject) {
      setShowEditProject(isEditing);
    }
  }, [isEditing]);

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    if (onSubTabChange) {
      onSubTabChange(tab);
    }
  };

  const handleToggleEditProject = (show) => {
    setShowEditProject(show);
    if (onEditChange) {
      onEditChange(show);
    }
  };

  const handleCopyProjectLink = () => {
    const url = window.location.href;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
      if (window.showToast) {
        window.showToast(`Enlace directo a "${project.name}" copiado al portapapeles`, 'success');
      }
    }
  };

  // Guard against client or disign accessing financial tabs
  useEffect(() => {
    if ((userRole === 'client' || isDesign) && (activeTab === 'payments' || activeTab === 'budget')) {
      handleSelectTab('general');
    }
  }, [userRole, isDesign, activeTab]);

  console.log("ProjectDetail transactions count:", transactions.length);
  console.log("ProjectDetail current project ID:", project.id);
  console.log("ProjectDetail transactions for project:", transactions.filter(t => String(t.projectId) === String(project.id)));

  
  // Modal states
  const [showScanner, setShowScanner] = useState(false);
  const [showReceipt, setShowReceipt] = useState(null); // holds payment object
  const [showExpenseReceipt, setShowExpenseReceipt] = useState(null); // holds expense transaction object
  const [showHitoPayments, setShowHitoPayments] = useState(null); // holds the active payment plan hito object
  const [showEditProject, setShowEditProject] = useState(isEditing || false); // toggle project edit modal
  const [newPayment, setNewPayment] = useState({
    id: null,
    amount: '',
    date: new Date().toISOString().split('T')[0],
    method: 'Transferencia',
    chequera: '',
    files: [] // { fileBase64, fileName, fileType }
  });
  const [showNewChequeraInputHito, setShowNewChequeraInputHito] = useState(false);
  const [newChequeraNameHito, setNewChequeraNameHito] = useState('');
  const [isSubmittingHitoPayment, setIsSubmittingHitoPayment] = useState(false);
  const [showPaymentReloadSuccess, setShowPaymentReloadSuccess] = useState(false);
  
  // Expense Logging Form State
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [viewingExpense, setViewingExpense] = useState(null); // { expense, budgetItemIdx }
  const [expenseData, setExpenseData] = useState({
    description: '',
    categoryIndex: 0,
    amount: '',
    date: new Date().toISOString().split('T')[0],
    personnelId: '',
    receiptBase64: '',
    chequera: ''
  });
  const [chequerasList, setChequerasList] = useState(() => getChequerasList());
  const [showNewChequeraInput, setShowNewChequeraInput] = useState(false);
  const [newChequeraName, setNewChequeraName] = useState('');
  const [expenseChequeraFilter, setExpenseChequeraFilter] = useState('all');

  // Timeline Progress Entry State
  const [showAddTimeline, setShowAddTimeline] = useState(false);
  const [timelineData, setTimelineData] = useState({
    id: null,
    description: '',
    uploadDate: new Date().toISOString().split('T')[0],
    phaseId: '',
    media: [] // Array of { fileBase64, fileType }
  });

  // Custom Budget Item State
  const [showAddBudgetItem, setShowAddBudgetItem] = useState(false);
  const [editingBudgetItemIndex, setEditingBudgetItemIndex] = useState(null);
  const [newBudgetItem, setNewBudgetItem] = useState({
    name: '',
    estimated: '',
    category: 'materials',
    personnelId: ''
  });
  const [calcPercentage, setCalcPercentage] = useState('');
  const [expensePercentage, setExpensePercentage] = useState('');
  const [expenseFilter, setExpenseFilter] = useState('all'); // 'all', 'assigned', 'unassigned'
  const [expenseStartDate, setExpenseStartDate] = useState('');
  const [expenseEndDate, setExpenseEndDate] = useState('');
  const [expenseMonthFilter, setExpenseMonthFilter] = useState('');
  const [expenseDateOrder, setExpenseDateOrder] = useState('desc'); // 'desc' (más recientes) o 'asc' (más antiguas)
  const [expensePersonnelFilter, setExpensePersonnelFilter] = useState('all');
  const [expandedBudgetItem, setExpandedBudgetItem] = useState(null); // idx of item whose embedded expenses are expanded

  // Restructure Payment Plan States
  const [showEditPaymentPlan, setShowEditPaymentPlan] = useState(false);
  const [tempPaymentPlan, setTempPaymentPlan] = useState([]);

  // Phase Management States
  const [showPhaseManager, setShowPhaseManager] = useState(false);
  const [tempPhases, setTempPhases] = useState([]);

  // Contacts and Notes States
  const [showAddContact, setShowAddContact] = useState(false);
  const [newContact, setNewContact] = useState({ name: '', phone: '', role: '' });
  
  const [showAddNote, setShowAddNote] = useState(false);
  const [newNote, setNewNote] = useState({ text: '' });

  const handleAddContact = async (e) => {
    e.preventDefault();
    if (!newContact.name.trim()) return;
    const updatedProject = {
      ...project,
      contacts: [...(project.contacts || []), { ...newContact, id: `contact_${Date.now()}` }]
    };
    await onUpdate(updatedProject);
    setNewContact({ name: '', phone: '', role: '' });
    setShowAddContact(false);
  };

  const handleRemoveContact = async (id) => {
    if (await window.confirmDialog('¿Eliminar este contacto?')) {
      const updatedProject = {
        ...project,
        contacts: (project.contacts || []).filter(c => c.id !== id)
      };
      await onUpdate(updatedProject);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!newNote.text.trim()) return;
    const updatedProject = {
      ...project,
      notes: [...(project.notes || []), { ...newNote, id: `note_${Date.now()}`, date: new Date().toISOString() }]
    };
    await onUpdate(updatedProject);
    setNewNote({ text: '' });
    setShowAddNote(false);
  };

  const handleRemoveNote = async (id) => {
    if (await window.confirmDialog('¿Eliminar esta nota?')) {
      const updatedProject = {
        ...project,
        notes: (project.notes || []).filter(n => n.id !== id)
      };
      await onUpdate(updatedProject);
    }
  };

  const handleEstimatedChange = (e) => {
    const val = e.target.value;
    setNewBudgetItem(prev => ({ ...prev, estimated: val }));
    const amt = parseFloat(val) || 0;
    if (amt > 0 && project.totalCost > 0) {
      setCalcPercentage(((amt / project.totalCost) * 100).toFixed(1));
    } else {
      setCalcPercentage('');
    }
  };

  const handleCalcPercentageChange = (e) => {
    const val = e.target.value;
    setCalcPercentage(val);
    const pct = parseFloat(val) || 0;
    setNewBudgetItem(prev => ({
      ...prev,
      estimated: pct > 0 ? Math.round((project.totalCost * pct) / 100) : ''
    }));
  };

  const handleOpenEditBudgetItem = (idx) => {
    const item = project.budgetItems[idx];
    setNewBudgetItem({
      name: item.name,
      estimated: item.estimated,
      category: item.category,
      personnelId: item.personnelId || ''
    });
    if (project.totalCost > 0) {
      setCalcPercentage(((item.estimated / project.totalCost) * 100).toFixed(1));
    } else {
      setCalcPercentage('');
    }
    setEditingBudgetItemIndex(idx);
    setShowAddBudgetItem(true);
  };

  const handleExpenseAmountChange = (e) => {
    const val = e.target.value;
    setExpenseData(prev => ({ ...prev, amount: val }));
    const amt = parseFloat(val) || 0;
    if (amt > 0 && project.totalCost > 0) {
      setExpensePercentage(((amt / project.totalCost) * 100).toFixed(2));
    } else {
      setExpensePercentage('');
    }
  };

  const handleExpensePercentageChange = (e) => {
    const val = e.target.value;
    setExpensePercentage(val);
    const pct = parseFloat(val) || 0;
    setExpenseData(prev => ({
      ...prev,
      amount: pct > 0 ? Math.round((project.totalCost * pct) / 100) : ''
    }));
  };

  // Load documents and gallery items on mount or update
  useEffect(() => {
    loadFiles();
  }, [project.id]);

  const loadFiles = async () => {
    const cachedDocsKey = `supabase_docs_${project.id}`;
    const cachedLogsKey = `supabase_logs_${project.id}`;

    // 1. Try loading from IndexedDB cache first for instant render
    try {
      const [cachedDocs, cachedLogs] = await Promise.all([
        getCachedData(cachedDocsKey),
        getCachedData(cachedLogsKey)
      ]);

      if (cachedDocs) setDocuments(cachedDocs);
      if (cachedLogs) setProgressLogs(cachedLogs);
    } catch (cacheErr) {
      console.warn('Failed to load cached files:', cacheErr);
    }

    // 2. Fetch fresh data from Supabase
    try {
      const docs = await getDocumentsForProject(project.id);
      const items = await getProgressLogsForProject(project.id);
      
      // Update React states
      setDocuments(docs);
      setProgressLogs(items);

      // Save fresh data to cache for next load
      try {
        await Promise.all([
          setCachedData(cachedDocsKey, docs),
          setCachedData(cachedLogsKey, items)
        ]);
      } catch (cacheErr) {
        console.warn('Failed to save files to cache:', cacheErr);
      }
    } catch (err) {
      console.error('Error loading files:', err);
    }
  };

  const formatCurrency = (value) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(value);
  };

  // Helper to determine if an expense or inventory material allocation belongs to a budget item
  const transactionBelongsToBudgetItem = (t, item) => {
    if (!t || !item) return false;
    if (String(t.projectId) !== String(project.id) || (t.type !== 'expense' && t.type !== 'inventory_allocation')) return false;
    if (t.description?.startsWith('[CANCELADO]') || t.description?.startsWith('[ANULADO]') || !t.amount) return false;

    // 1. Match by budgetItemId / item.id
    if (t.budgetItemId && item.id && String(t.budgetItemId) === String(item.id)) return true;

    // 2. Match by budgetItemName / item.name
    if (t.budgetItemName && t.budgetItemName === item.name) return true;

    // 3. Match by description prefix (e.g. "NombreRenglón || ...")
    if (t.description && t.description.startsWith(item.name + ' || ')) return true;

    // If the transaction was explicitly created for another budget item, NEVER match this one
    const isExplicitlyForAnotherItem = 
      (t.budgetItemId && (!item.id || String(t.budgetItemId) !== String(item.id))) ||
      (t.budgetItemName && t.budgetItemName !== item.name) ||
      (t.description && t.description.includes(' || ') && !t.description.startsWith(item.name + ' || '));

    if (isExplicitlyForAnotherItem) {
      return false;
    }

    // 4. Fallback: Only if transaction has NO budget item specified, match by contractor
    // ONLY IF this is the sole budget item in the project assigned to this contractor.
    // (Prevents duplicating an expense across multiple renglones assigned to the same person)
    if (item.personnelId && t.personnelId && String(item.personnelId) === String(t.personnelId)) {
      const allItemsForPerson = (project.budgetItems || []).filter(b => b.personnelId && String(b.personnelId) === String(t.personnelId));
      if (allItemsForPerson.length === 1) {
        return true;
      }
    }

    return false;
  };

  // 1. Payment Hito Status Update with partial payments & comprobantes
  const handlePaymentFileChange = (e) => {
    const filesList = Array.from(e.target.files);
    if (!filesList.length) return;

    filesList.forEach(file => {
      const fileType = file.type.includes('pdf') ? 'pdf' : 'image';
      const reader = new FileReader();
      reader.onload = async () => {
        let base64Result = reader.result;
        if (fileType === 'image') {
          base64Result = await compressImage(base64Result);
        }
        setNewPayment(prev => ({
          ...prev,
          files: [
            ...prev.files,
            { fileBase64: base64Result, fileName: file.name, fileType }
          ]
        }));
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const handleRemovePaymentFile = (index) => {
    setNewPayment(prev => ({
      ...prev,
      files: prev.files.filter((_, i) => i !== index)
    }));
  };

  const handleSavePaymentSubmit = async (e) => {
    e.preventDefault();
    const amt = parseFloat(newPayment.amount);
    if (isNaN(amt) || amt <= 0) {
      alert('Por favor ingresa un monto válido.');
      return;
    }

    const payId = `pay_${new Date().getTime()}`;
    const selectedChequera = (newPayment.chequera || '').trim();
    const newPayItem = {
      id: payId,
      amount: amt,
      date: newPayment.date,
      method: newPayment.method,
      chequera: selectedChequera,
      files: newPayment.files
    };

    // Calculate milestone payments
    // Look up fresh milestone from project or showHitoPayments to prevent stale reference
    const currentMilestone = (project.paymentPlan && project.paymentPlan.find(h => h.id === showHitoPayments.id)) || showHitoPayments;
    const existingPayments = currentMilestone.payments && Array.isArray(currentMilestone.payments)
      ? currentMilestone.payments
      : (currentMilestone.status === 'paid' ? [{ id: 'legacy', amount: currentMilestone.amount, date: currentMilestone.paidDate || currentMilestone.dueDate, method: 'Transferencia', chequera: '', files: [] }] : []);
    
    // Check if payId already exists (prevent duplicate)
    const updatedPaymentsList = existingPayments.some(p => p.id === newPayItem.id)
      ? existingPayments.map(p => p.id === newPayItem.id ? newPayItem : p)
      : [...existingPayments, newPayItem];

    const hitoTotalPaid = updatedPaymentsList.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const updatedStatus = hitoTotalPaid >= currentMilestone.amount ? 'paid' : 'partial';

    const updatedPaymentPlan = (project.paymentPlan || []).map(h => {
      if (h.id === showHitoPayments.id) {
        return {
          ...h,
          payments: updatedPaymentsList,
          status: updatedStatus,
          paidDate: updatedStatus === 'paid' ? newPayment.date : null
        };
      }
      return h;
    });

    const updatedProject = { ...project, paymentPlan: updatedPaymentPlan };

    // Ledger income transaction with complete metadata and receipt link
    const newTx = {
      id: `tx_pay_${payId}`,
      projectId: project.id,
      projectName: project.name,
      type: 'income',
      category: 'client_payment',
      milestoneId: showHitoPayments.id,
      milestoneName: showHitoPayments.name,
      paymentId: payId,
      skipMilestoneSync: true, // Prevents race condition: ProjectDetail handles paymentPlan update directly
      method: newPayment.method,
      chequera: selectedChequera,
      account: selectedChequera,
      description: `Cobro Parcial Hito: ${showHitoPayments.name} (${newPayment.method}) - Obra: ${project.name} [Chequera: ${selectedChequera}]`,
      amount: amt,
      date: newPayment.date,
      receiptBase64: newPayment.files && newPayment.files.length > 0 ? (newPayment.files[0].fileBase64 || newPayment.files[0].base64 || '') : null,
      files: newPayment.files || []
    };

    try {
      setIsSubmittingHitoPayment(true);
      if (typeof logGlobalTransaction === 'function') {
        logGlobalTransaction(newTx);
      }
      await onUpdate(updatedProject);
      
      // Update local modal state with updated milestone
      const updatedHito = updatedPaymentPlan.find(h => h.id === showHitoPayments.id);
      if (updatedHito) {
        setShowHitoPayments(updatedHito);
      }

      // Reset form
      setNewPayment({
        id: null,
        amount: '',
        date: new Date().toISOString().split('T')[0],
        method: 'Transferencia',
        files: []
      });

      // Show brief reload/success indicator then hide automatically once visually reflected
      setShowPaymentReloadSuccess(true);
      setTimeout(() => {
        setShowPaymentReloadSuccess(false);
      }, 1500);
    } catch (err) {
      console.error(err);
      alert('Error al registrar abono.');
    } finally {
      setIsSubmittingHitoPayment(false);
    }
  };

  const handleDeletePayment = async (paymentId) => {
    if (!await window.confirmDialog('¿Estás seguro de eliminar este comprobante de abono? El saldo se actualizará y la transacción asociada se borrará del libro de caja.')) return;

    const currentMilestone = project.paymentPlan.find(h => h.id === showHitoPayments.id);
    const existingPayments = currentMilestone.payments || (currentMilestone.status === 'paid' ? [{ id: 'legacy', amount: currentMilestone.amount, date: currentMilestone.paidDate || currentMilestone.dueDate, method: 'Transferencia', files: [] }] : []);
    
    const updatedPaymentsList = existingPayments.filter(p => p.id !== paymentId);
    const hitoTotalPaid = updatedPaymentsList.reduce((s, p) => s + p.amount, 0);
    const updatedStatus = hitoTotalPaid >= currentMilestone.amount 
      ? 'paid' 
      : (hitoTotalPaid > 0 ? 'partial' : 'pending');

    const updatedPaymentPlan = project.paymentPlan.map(h => {
      if (h.id === showHitoPayments.id) {
        return {
          ...h,
          payments: updatedPaymentsList,
          status: updatedStatus,
          paidDate: updatedStatus === 'paid' ? (updatedPaymentsList[updatedPaymentsList.length - 1]?.date || null) : null
        };
      }
      return h;
    });

    const updatedProject = { ...project, paymentPlan: updatedPaymentPlan };

    try {
      if (paymentId !== 'legacy') {
        const txId = `tx_pay_${paymentId}`;
        const transactionToCancel = transactions.find(t => String(t.id) === String(txId));
        if (transactionToCancel) {
          const updatedTx = {
            ...transactionToCancel,
            description: `[CANCELADO] (Monto original: ${formatCurrency(transactionToCancel.amount)}) - ${transactionToCancel.description}`,
            amount: 0
          };
          if (typeof logGlobalTransaction === 'function') {
            await logGlobalTransaction(updatedTx);
          } else {
            await saveItem('transactions', updatedTx);
          }
        }
      }
      await onUpdate(updatedProject);

      // Update local modal state
      const updatedHito = updatedPaymentPlan.find(h => h.id === showHitoPayments.id);
      setShowHitoPayments(updatedHito);
    } catch (err) {
      console.error(err);
      alert('Error al eliminar abono.');
    }
  };

  // 2. Add / Edit Expense to a Budget Category
  const handleAddExpenseSubmit = async (e) => {
    e.preventDefault();
    if (isSavingExpense) return; // Prevent double submission

    const amt = parseFloat(expenseData.amount);
    if (!expenseData.description.trim() || isNaN(amt) || amt <= 0) {
      if (window.showToast) {
        window.showToast('Por favor ingresa detalles y valor de gasto válidos.', 'error');
      } else {
        alert('Por favor ingresa detalles y valor de gasto válidos.');
      }
      return;
    }

    const catIdx = expenseData.categoryIndex;
    const updatedBudgetItems = [...project.budgetItems];
    const category = updatedBudgetItems[catIdx];

    if (!category) {
      if (window.showToast) {
        window.showToast('Renglón presupuestario no encontrado.', 'error');
      } else {
        alert('Renglón presupuestario no encontrado.');
      }
      return;
    }

    // Ensure category has an id for strong linkage
    if (!category.id) {
      category.id = `bi_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
    }

    const personIdToUse = expenseData.personnelId || category.personnelId || null;
    let selectedPerson = null;
    let selectedPersonnelSuffix = '';
    if (personIdToUse) {
      selectedPerson = personnel.find(p => p.id === personIdToUse);
      if (selectedPerson) {
        selectedPersonnelSuffix = ` [Pagado a: ${selectedPerson.name} - Cédula: ${selectedPerson.documentId}]`;
      }
    }

    const selectedChequera = (expenseData.chequera || '').trim();
    const chequeraSuffix = selectedChequera ? ` [Chequera: ${selectedChequera}]` : '';

    // Log in global ledger with full metadata
    const newTx = {
      projectId: project.id,
      projectName: project.name,
      type: 'expense',
      category: category.category, // 'materials' | 'labor' | 'permits'
      budgetItemId: category.id || null,
      budgetItemName: category.name,
      personnelId: personIdToUse,
      personnelName: selectedPerson ? selectedPerson.name : null,
      chequera: selectedChequera,
      account: selectedChequera,
      method: selectedChequera || 'Transferencia',
      description: `${category.name} || Compra: ${expenseData.description}${selectedPersonnelSuffix}${chequeraSuffix} (Obra: ${project.name})`,
      amount: amt,
      date: expenseData.date,
      receiptBase64: expenseData.receiptBase64 || null
    };

    setIsSavingExpense(true);
    if (window.setGlobalLoading) window.setGlobalLoading(true);

    try {
      if (editingExpenseId !== null) {
        // Editing existing expense
        const oldTx = transactions.find(t => String(t.id) === String(editingExpenseId));
        if (oldTx) {
          const oldAmt = oldTx.amount;
          // Find old budget item name from description or ID
          const oldBudgetItemName = oldTx.description.split(' || ')[0];
          let oldBudgetItem = updatedBudgetItems.find(item => 
            (oldTx.budgetItemId && item.id === oldTx.budgetItemId) ||
            item.name === oldBudgetItemName
          );
          if (!oldBudgetItem) {
            oldBudgetItem = updatedBudgetItems.find(item => item.category === oldTx.category);
          }
          if (oldBudgetItem) {
            oldBudgetItem.actual = Math.max(0, (oldBudgetItem.actual || 0) - oldAmt);
          }
        }

        // Add new amount to currently selected category
        category.actual = (category.actual || 0) + amt;

        // Save updated transaction in database + update UI & local cache immediately
        const updatedTxObj = {
          ...oldTx,
          ...newTx,
          id: editingExpenseId
        };
        if (typeof logGlobalTransaction === 'function') {
          await logGlobalTransaction(updatedTxObj, { rethrow: true });
        } else {
          await saveItem('transactions', updatedTxObj);
        }
      } else {
        // Creating new expense
        category.actual = (category.actual || 0) + amt;

        // Save new transaction + update UI & local cache immediately
        const txWithId = {
          ...newTx,
          id: `tx_${new Date().getTime()}`
        };
        if (typeof logGlobalTransaction === 'function') {
          await logGlobalTransaction(txWithId, { rethrow: true });
        } else {
          await saveItem('transactions', txWithId);
        }
      }

      const updatedProject = {
        ...project,
        budgetItems: updatedBudgetItems
      };

      await onUpdate(updatedProject);

      // Reset Form & close modal ONLY after completing save
      setExpenseData({
        description: '',
        categoryIndex: 0,
        amount: '',
        date: new Date().toISOString().split('T')[0],
        personnelId: '',
        receiptBase64: '',
        chequera: ''
      });
      setShowNewChequeraInput(false);
      setNewChequeraName('');
      setEditingExpenseId(null);
      setShowAddExpense(false);

      if (window.showToast) {
        window.showToast('Registro guardado correctamente', 'success');
      } else {
        alert('Registro guardado correctamente');
      }
    } catch (err) {
      console.error(err);
      if (window.showToast) {
        window.showToast('Error al guardar la transacción.', 'error');
      } else {
        alert('Error al guardar la transacción.');
      }
    } finally {
      setIsSavingExpense(false);
      if (window.setGlobalLoading) window.setGlobalLoading(false);
    }
  };

  const handleOpenEditExpense = (exp, budgetItemIdx) => {
    const parts = exp.description.split(' || ');
    const originalDesc = parts[1] ? parts[1].replace(`Compra: `, '').replace(` (Obra: ${project.name})`, '') : exp.description;

    // Detect associated personnel (check direct ID first, fallback to regex in desc)
    let foundPersonnelId = exp.personnelId || '';
    if (!foundPersonnelId && personnel && personnel.length > 0) {
      const match = originalDesc.match(/\[Pagado a: .*? - Cédula: (.*?)\]/);
      if (match && match[1]) {
        const docId = match[1].trim();
        const p = personnel.find(person => person.documentId === docId);
        if (p) foundPersonnelId = p.id;
      }
    }

    const currentChequera = extractChequera(exp) || '';
    const cleanedDesc = cleanPurchaseDescription(exp.description, project.name);

    // Resolve which budget item matches this expense
    let resolvedIdx = budgetItemIdx;
    if (project.budgetItems && project.budgetItems.length > 0) {
      let foundIdx = project.budgetItems.findIndex(b => 
        (exp.budgetItemId && b.id && String(b.id) === String(exp.budgetItemId)) ||
        (parts[0] && b.name === parts[0])
      );
      if (foundIdx === -1 && foundPersonnelId) {
        const itemsWithPerson = project.budgetItems
          .map((b, i) => ({ b, i }))
          .filter(({ b }) => b.personnelId === foundPersonnelId);
        if (itemsWithPerson.length === 1) {
          foundIdx = itemsWithPerson[0].i;
        }
      }
      if (foundIdx !== -1) resolvedIdx = foundIdx;
    }

    // Thoroughly resolve receipt image from exp or fallback to transactions
    let foundReceipt = exp.receiptBase64 
      || exp.receipt_base64 
      || exp.fileBase64 
      || exp.receipt 
      || (exp.files && exp.files[0] && (exp.files[0].fileBase64 || exp.files[0].base64 || exp.files[0].url));

    if (!foundReceipt && exp.id && transactions && transactions.length > 0) {
      const matchTx = transactions.find(t => String(t.id) === String(exp.id));
      if (matchTx) {
        foundReceipt = matchTx.receiptBase64 
          || matchTx.receipt_base64 
          || matchTx.fileBase64 
          || matchTx.receipt 
          || (matchTx.files && matchTx.files[0] && (matchTx.files[0].fileBase64 || matchTx.files[0].base64 || matchTx.files[0].url));
      }
    }

    setExpenseData({
      description: cleanedDesc,
      categoryIndex: resolvedIdx,
      amount: exp.amount.toString(),
      date: exp.date,
      personnelId: foundPersonnelId,
      receiptBase64: foundReceipt || '',
      chequera: currentChequera
    });
    setShowNewChequeraInput(false);
    setNewChequeraName('');
    setEditingExpenseId(exp.id);
    if (project.totalCost > 0) {
      setExpensePercentage(((exp.amount / project.totalCost) * 100).toFixed(2));
    } else {
      setExpensePercentage('');
    }
    setShowAddExpense(true);
  };

  const handleDeleteExpense = async (exp, budgetItemIdx) => {
    if (await window.confirmDialog(`¿Seguro que deseas eliminar el gasto "${exp.description.split(' || ')[1] || exp.description}" por valor de ${formatCurrency(exp.amount)}?`)) {
      if (window.setGlobalLoading) window.setGlobalLoading(true);
      try {
        const updatedBudgetItems = [...project.budgetItems];
        
        // Find which budget item to deduct from
        const parts = exp.description.split(' || ');
        let category = null;
        if (parts[1]) {
          category = updatedBudgetItems.find(item => item.name === parts[0]);
        } else {
          category = updatedBudgetItems[budgetItemIdx] || updatedBudgetItems.find(item => item.category === exp.category);
        }

        if (category) {
          category.actual = Math.max(0, (category.actual || 0) - exp.amount);
        }

        const updatedProject = {
          ...project,
          budgetItems: updatedBudgetItems
        };

        // Mark transaction as canceled in ledger + update UI & local cache immediately
        const transactionToCancel = transactions.find(t => String(t.id) === String(exp.id));
        if (transactionToCancel) {
          const updatedTx = {
            ...transactionToCancel,
            description: `[CANCELADO] (Monto original: ${formatCurrency(transactionToCancel.amount)}) - ${transactionToCancel.description}`,
            amount: 0
          };
          if (typeof logGlobalTransaction === 'function') {
            await logGlobalTransaction(updatedTx, { rethrow: true });
          } else {
            await saveItem('transactions', updatedTx);
          }
        }
        
        // Save project changes
        await onUpdate(updatedProject);
        if (window.showToast) {
          window.showToast('Gasto eliminado correctamente', 'success');
        } else {
          alert('Gasto eliminado correctamente');
        }
      } catch (err) {
        console.error(err);
        if (window.showToast) {
          window.showToast('Error al eliminar el gasto.', 'error');
        } else {
          alert('Error al eliminar el gasto.');
        }
      } finally {
        if (window.setGlobalLoading) window.setGlobalLoading(false);
      }
    }
  };

  // Add Custom Budget Item
  const handleAddBudgetItemSubmit = (e) => {
    e.preventDefault();
    const est = parseFloat(newBudgetItem.estimated);
    if (!newBudgetItem.name.trim() || est <= 0) {
      alert('Por favor ingresa nombre y estimación presupuestal válidos.');
      return;
    }

    let updatedBudgetItems;
    if (editingBudgetItemIndex !== null) {
      // Editing existing
      updatedBudgetItems = project.budgetItems.map((item, idx) => {
        if (idx === editingBudgetItemIndex) {
          return {
            ...item,
            id: item.id || `bi_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            name: newBudgetItem.name.trim(),
            estimated: est,
            category: newBudgetItem.category,
            personnelId: newBudgetItem.personnelId || null
          };
        }
        return item;
      });
    } else {
      // Adding new
      const newItem = {
        id: `bi_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
        name: newBudgetItem.name.trim(),
        estimated: est,
        actual: 0,
        category: newBudgetItem.category,
        personnelId: newBudgetItem.personnelId || null
      };
      updatedBudgetItems = [...project.budgetItems, newItem];
    }

    const updatedProject = {
      ...project,
      budgetItems: updatedBudgetItems
    };

    onUpdate(updatedProject);

    // Reset
    setNewBudgetItem({
      name: '',
      estimated: '',
      category: 'materials',
      personnelId: ''
    });
    setEditingBudgetItemIndex(null);
    setShowAddBudgetItem(false);
  };

  // Remove Custom Budget Item
  const handleRemoveBudgetItem = async (idx) => {
    const item = project.budgetItems[idx];
    let msg = `¿Seguro que deseas eliminar el renglón presupuestario "${item.name}"?`;
    if (item.actual > 0) {
      msg = `¡Atención! El renglón "${item.name}" ya tiene gastos acumulados de ${formatCurrency(item.actual)}. Si lo eliminas, estos gastos seguirán en la contabilidad general pero no aparecerán aquí. ¿Deseas eliminarlo de todos modos?`;
    }
    if (await window.confirmDialog(msg)) {
      const updatedBudgetItems = project.budgetItems.filter((_, i) => i !== idx);
      const updatedProject = {
        ...project,
        budgetItems: updatedBudgetItems
      };
      onUpdate(updatedProject);
    }
  };

  // Payment Plan Restructuring Handlers
  const handleOpenEditPaymentPlan = () => {
    // Clone payment plan
    setTempPaymentPlan(JSON.parse(JSON.stringify(project.paymentPlan)));
    setShowEditPaymentPlan(true);
  };

  const handleTempPaymentChange = (id, field, value) => {
    setTempPaymentPlan(prev => {
      return prev.map(p => {
        if (p.id === id) {
          const item = { ...p };
          if (field === 'percentage') {
            const pct = parseFloat(value) || 0;
            item.percentage = pct;
            item.amount = Math.round((project.totalCost * pct) / 100);
          } else if (field === 'amount') {
            const amt = parseFloat(value) || 0;
            item.amount = amt;
            item.percentage = project.totalCost > 0 ? parseFloat(((amt / project.totalCost) * 100).toFixed(2)) : 0;
          } else {
            item[field] = value;
          }
          return item;
        }
        return p;
      });
    });
  };

  const handleAddTempPayment = () => {
    setTempPaymentPlan(prev => [
      ...prev,
      {
        id: `p_new_${new Date().getTime()}`,
        name: '',
        percentage: 0,
        amount: 0,
        dueDate: '',
        status: 'pending',
        paidDate: null
      }
    ]);
  };

  const handleRemoveTempPayment = (id) => {
    setTempPaymentPlan(prev => prev.filter(p => p.id !== id));
  };

  const handleSavePaymentPlan = async () => {
    const totalPct = tempPaymentPlan.reduce((sum, p) => sum + (parseFloat(p.percentage) || 0), 0);
    const totalAmount = tempPaymentPlan.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
    const isPlanValid = Math.abs(totalPct - 100) < 0.1 || totalAmount === project.totalCost;

    if (!isPlanValid) {
      const proceed = await window.confirmDialog(`⚠️ Advertencia: El plan de pagos no cubre el 100% del proyecto (suma de porcentajes: ${totalPct.toFixed(2)}%, suma de montos: ${formatCurrency(totalAmount)} de ${formatCurrency(project.totalCost)}).\n\n¿Deseas guardar de todas formas?`);
      if (!proceed) return;
    }

    const hasEmptyName = tempPaymentPlan.some(p => !p.name.trim());
    if (hasEmptyName) {
      alert('Por favor ingresa un nombre o descripción para todos los hitos.');
      return;
    }

    const updatedProject = {
      ...project,
      paymentPlan: tempPaymentPlan
    };

    onUpdate(updatedProject);
    setShowEditPaymentPlan(false);
  };

  // 3. Add Timeline progress update with multiple images/videos
  const handleTimelineFilesChange = (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;

    files.forEach(file => {
      const fileType = file.type.startsWith('video/') ? 'video' : 'image';
      const reader = new FileReader();
      reader.onload = async () => {
        let base64Result = reader.result;
        if (fileType === 'image') {
          base64Result = await compressImage(base64Result);
        }
        setTimelineData(prev => ({
          ...prev,
          media: [
            ...prev.media,
            { fileBase64: base64Result, fileType }
          ]
        }));
      };
      reader.readAsDataURL(file);
    });
    // Limpiar input
    e.target.value = '';
  };

  const handleRemoveMedia = (index) => {
    setTimelineData(prev => ({
      ...prev,
      media: prev.media.filter((_, i) => i !== index)
    }));
  };

  const handleAddTimelineSubmit = async (e) => {
    e.preventDefault();
    if (!timelineData.description.trim()) {
      alert('Ingresa una descripción del avance.');
      return;
    }

    try {
      await saveProgressLog({
        id: timelineData.id,
        projectId: project.id,
        description: timelineData.description,
        uploadDate: timelineData.uploadDate,
        phaseId: timelineData.phaseId,
        media: timelineData.media
      });
      
      await loadFiles();
      setShowAddTimeline(false);
      setTimelineData({
        id: null,
        description: '',
        uploadDate: new Date().toISOString().split('T')[0],
        media: []
      });
    } catch (err) {
      console.error('Error saving progress log:', err);
      alert('Ocurrió un error al guardar el avance de obra.');
    }
  };

  const handleDeleteDoc = async (id) => {
    if (await window.confirmDialog('¿Estás seguro de eliminar este documento del expediente?')) {
      await deleteItem('documents', id);
      loadFiles();
    }
  };

  const handleSaveDocMetadata = async (e) => {
    e.preventDefault();
    if (!editingDocData.name.trim()) {
      alert('Por favor ingresa un nombre para el documento.');
      return;
    }
    try {
      const updatedDoc = {
        ...activeViewDocument,
        name: editingDocData.name.trim(),
        type: editingDocData.type,
        ...(editingDocData.fileBase64 ? { fileBase64: editingDocData.fileBase64 } : {})
      };
      await saveItem('documents', updatedDoc);
      setIsEditingDoc(false);
      setActiveViewDocument(updatedDoc);
      await loadFiles();
    } catch (err) {
      console.error('Error saving document metadata:', err);
      alert('Ocurrió un error al actualizar los datos del documento.');
    }
  };

  const handleDeleteProgressLog = async (id) => {
    if (await window.confirmDialog('¿Estás seguro de eliminar este registro de avance?')) {
      try {
        await deleteProgressLog(id);
        await loadFiles();
      } catch (err) {
        console.error('Error deleting progress log:', err);
        alert('Ocurrió un error al eliminar el avance de obra.');
      }
    }
  };

  // Calculate totals (including partial payments)
  const totalPaid = project.paymentPlan.reduce((sum, p) => {
    const paidForHito = p.payments && p.payments.length > 0
      ? p.payments.reduce((s, pay) => s + pay.amount, 0)
      : (p.status === 'paid' ? p.amount : 0);
    return sum + paidForHito;
  }, 0);

  const totalBudgetEst = (project.budgetItems || []).reduce((sum, i) => sum + (i.estimated || 0), 0);
  const totalBudgetAct = (project.budgetItems || []).reduce((sum, i) => {
    const expenses = transactions.filter(t => transactionBelongsToBudgetItem(t, i));
    const spent = expenses.length > 0 ? expenses.reduce((s, e) => s + (e.amount || 0), 0) : (i.actual || 0);
    return sum + spent;
  }, 0);

  return (
    <div className="project-detail-view animate-fade-in">
      {/* Header Navigation */}
      <div style={{ display: 'flex', gap: '15px', alignItems: 'center', marginBottom: '25px', justifyContent: 'space-between', width: '100%', maxWidth: '100%', minWidth: 0, flexWrap: 'wrap', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', gap: '15px', alignItems: 'center', flex: '1 1 auto', minWidth: 0 }}>
          <button className="btn-icon" onClick={onBack}>
            <ArrowLeft size={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
              {userRole === 'client' ? 'Portal del Cliente / Seguimiento de Obra' : isDesign ? 'Expediente Técnico y Planos' : 'Obra / Detalles'}
            </span>
            <h2 style={{ margin: 0, fontSize: '1.6rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '10px', wordBreak: 'break-word', overflowWrap: 'anywhere', flexWrap: 'wrap' }}>
              {project.name}
              {userRole !== 'viewer' && userRole !== 'client' && !isDesign && (
                <button 
                  type="button"
                  className="btn-icon" 
                  onClick={() => handleToggleEditProject(true)} 
                  title="Editar Ficha Técnica" 
                  style={{ padding: '6px', color: 'var(--primary-cyan)', background: 'transparent', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                >
                  <Edit3 size={16} />
                </button>
              )}
              <button 
                type="button"
                className="btn-icon" 
                onClick={handleCopyProjectLink} 
                title="Copiar enlace directo de esta obra" 
                style={{ 
                  padding: '6px', 
                  color: copiedLink ? '#10b981' : 'var(--text-secondary)', 
                  background: 'transparent', 
                  border: 'none', 
                  cursor: 'pointer', 
                  display: 'flex', 
                  alignItems: 'center',
                  transition: 'color 0.2s ease'
                }}
              >
                {copiedLink ? <Check size={16} /> : <Link2 size={16} />}
              </button>
            </h2>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {userRole !== 'viewer' && userRole !== 'client' && !isDesign ? (
            <select
              className="badge"
              style={{
                cursor: 'pointer',
                border: '1px solid var(--border-glass-active)',
                background: project.status === 'planning' ? 'rgba(56, 189, 248, 0.15)' :
                            project.status === 'active' ? 'rgba(16, 185, 129, 0.15)' :
                            project.status === 'halted' ? 'rgba(244, 63, 94, 0.15)' :
                            'rgba(167, 139, 250, 0.15)',
                color: project.status === 'planning' ? 'var(--primary-cyan)' :
                       project.status === 'active' ? 'var(--primary-teal)' :
                       project.status === 'halted' ? 'var(--primary-red)' :
                       '#a78bfa',
                fontWeight: 700,
                padding: '6px 12px',
                borderRadius: '8px'
              }}
              value={project.status || 'planning'}
              onChange={async (e) => {
                const newStatus = e.target.value;
                let newProgress = project.progress;
                if (newStatus === 'completed' && newProgress < 100) {
                  newProgress = 100;
                } else if (newStatus === 'planning' && newProgress > 0) {
                  // Keep as is or confirm
                } else if (newStatus === 'active' && newProgress === 0) {
                  newProgress = 5; // Initial advancement when marked in obra
                }
                await onUpdate({
                  ...project,
                  status: newStatus,
                  progress: newProgress
                });
              }}
              title="Cambiar estado general de la obra"
            >
              <option value="planning" style={{ background: '#1e293b', color: '#fff' }}>Planificación</option>
              <option value="active" style={{ background: '#1e293b', color: '#fff' }}>En Obra / En Avance</option>
              <option value="halted" style={{ background: '#1e293b', color: '#fff' }}>Detenido</option>
              <option value="completed" style={{ background: '#1e293b', color: '#fff' }}>Terminado (100%)</option>
            </select>
          ) : (
            project.status === 'planning' ? (
              <span className="badge badge-planning">Planificación</span>
            ) : project.status === 'active' ? (
              <span className="badge badge-progress">En Obra</span>
            ) : project.status === 'halted' ? (
              <span className="badge badge-halted">Detenido</span>
            ) : (
              <span className="badge badge-completed">Terminado</span>
            )
          )}
        </div>
      </div>

      {/* Tabs Menu */}
      <div className="tabs-header project-tabs-header">
        <button 
          className={`tab-btn project-tab-btn ${activeTab === 'general' ? 'active' : ''}`} 
          onClick={() => handleSelectTab('general')}
          title="Resumen General"
        >
          <Info size={18} className="tab-btn-icon" />
          <span className="tab-btn-text">Resumen General</span>
        </button>

        {userRole !== 'client' && !isDesign && (
          <button 
            className={`tab-btn project-tab-btn ${activeTab === 'payments' ? 'active' : ''}`} 
            onClick={() => handleSelectTab('payments')}
            title={`Plan de Pagos (${project.paymentPlan.length})`}
          >
            <CreditCard size={18} className="tab-btn-icon" />
            <span className="tab-btn-text">Plan de Pagos</span>
            {project.paymentPlan.length > 0 && (
              <span className="tab-badge">{project.paymentPlan.length}</span>
            )}
          </button>
        )}

        {userRole !== 'client' && !isDesign && (
          <button 
            className={`tab-btn project-tab-btn ${activeTab === 'budget' ? 'active' : ''}`} 
            onClick={() => handleSelectTab('budget')}
            title="Presupuesto y Gastos"
          >
            <Calculator size={18} className="tab-btn-icon" />
            <span className="tab-btn-text">Presupuesto y Gastos</span>
          </button>
        )}

        <button 
          className={`tab-btn project-tab-btn ${activeTab === 'docs' ? 'active' : ''}`} 
          onClick={() => handleSelectTab('docs')}
          title={`Expediente Documentos (${documents.length})`}
        >
          <FolderOpen size={18} className="tab-btn-icon" />
          <span className="tab-btn-text">Expediente Documentos</span>
          {documents.length > 0 && (
            <span className="tab-badge">{documents.length}</span>
          )}
        </button>

        <button 
          className={`tab-btn project-tab-btn ${activeTab === 'gallery' ? 'active' : ''}`} 
          onClick={() => handleSelectTab('gallery')}
          title={`Bitácora y Avances (${progressLogs.length})`}
        >
          <Camera size={18} className="tab-btn-icon" />
          <span className="tab-btn-text">Bitácora y Avances</span>
          {progressLogs.length > 0 && (
            <span className="tab-badge">{progressLogs.length}</span>
          )}
        </button>
      </div>

      {/* 1. GENERAL TAB */}
      {activeTab === 'general' && (
        <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="grid-2">
            {/* Project Details Panel */}
            <div className="glass-panel" style={{ padding: '22px' }}>
              <h3 style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '10px', marginBottom: '15px' }}>
                Ficha Técnica
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '0.95rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Cliente:</span>
                  <span style={{ fontWeight: 600 }}>{project.clientName}</span>
                </div>
                {!isDesign && project.clientDocumentId && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Cédula / Documento:</span>
                    <span style={{ fontWeight: 600, color: 'var(--primary-cyan)' }}>{project.clientDocumentId}</span>
                  </div>
                )}
                {!isDesign && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Teléfono:</span>
                    <span>{project.clientPhone || 'No registrado'}</span>
                  </div>
                )}
                {!isDesign && (
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Email:</span>
                    <span>{project.clientEmail || 'No registrado'}</span>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Fecha Inicio Obra:</span>
                  <span>{project.startDate}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Fecha Estimada Fin:</span>
                  <span>{project.endDate || 'Abierto'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Project Manager:</span>
                  <span style={{ color: 'var(--primary-cyan)', fontWeight: 600 }}>
                    {project.managerName || 'No asignado'} {!isDesign && project.managerPhone ? `(${project.managerPhone})` : ''}
                  </span>
                </div>
                {userRole !== 'client' && !isDesign && (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-glass)', paddingTop: '10px', marginTop: '5px' }}>
                      <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Presupuesto Contratado:</span>
                      <span style={{ fontWeight: 800, color: 'var(--primary-teal)' }}>{formatCurrency(project.totalCost)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Total Cobrado:</span>
                      <span style={{ fontWeight: 800, color: 'var(--primary-cyan)' }}>{formatCurrency(totalPaid)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Saldo Pendiente:</span>
                      <span style={{ fontWeight: 700, color: 'var(--primary-orange)' }}>{formatCurrency(project.totalCost - totalPaid)}</span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Address and Geoposition Map */}
            <div className="glass-panel" style={{ padding: '22px', display: 'flex', flexDirection: 'column' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px' }}>
                <MapPin size={18} style={{ color: 'var(--primary-cyan)' }} />
                Ubicación Satelital
              </h3>
              <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '15px' }}>
                <strong>Dirección:</strong> {project.location?.customAddress || project.location?.address || 'Sin dirección registrada'}
                {project.location?.customAddress && project.location?.address && (
                  <span style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    <strong>Ref. Mapa:</strong> {project.location.address}
                  </span>
                )}
              </p>
              
              {/* Simple read-only static iframe map preview or dynamic OSM embed */}
              <div style={{ flex: 1, minHeight: '180px', borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-glass)' }}>
                <iframe
                  width="100%"
                  height="100%"
                  frameBorder="0"
                  scrolling="no"
                  marginHeight="0"
                  marginWidth="0"
                  src={`https://maps.google.com/maps?q=${project.location?.lat || 6.2518},${project.location?.lng || -75.5636}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
                  style={{ filter: 'grayscale(0.6) invert(0.95) contrast(1.2) hue-rotate(180deg)' }}
                ></iframe>
              </div>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="glass-panel" style={{ padding: '20px', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-around', gap: '20px' }}>
            <div style={{ textAlign: 'center' }}>
              <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '5px' }}>Progreso Físico</div>
              {(() => {
                const phaseProg = (project.phases && Array.isArray(project.phases) && project.phases.length > 0)
                  ? Math.round(project.phases.reduce((acc, p) => acc + (Number(p.progress) || 0), 0) / project.phases.length)
                  : (project.status === 'completed' ? 100 : (Number(project.progress) || 0));
                const progVal = Math.max(0, Math.min(100, phaseProg));
                return (
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: progVal === 100 ? '#10b981' : 'var(--primary-cyan)' }}>
                    {progVal}%
                  </div>
                );
              })()}
            </div>
            <div style={{ borderLeft: '1px solid var(--border-glass)' }}></div>
            {userRole === 'client' || isDesign ? (
              <>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '5px' }}>Bitácora de Avances</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--primary-teal)' }}>
                    {progressLogs.length}
                  </div>
                </div>
                <div style={{ borderLeft: '1px solid var(--border-glass)' }}></div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '5px' }}>Documentos y Planos</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--primary-cyan)' }}>
                    {documents.length}
                  </div>
                </div>
              </>
            ) : (
              <>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '5px' }}>Cobrado Hitos</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--primary-teal)' }}>
                    {Math.round((totalPaid / project.totalCost) * 100)}%
                  </div>
                </div>
                <div style={{ borderLeft: '1px solid var(--border-glass)' }}></div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase', marginBottom: '5px' }}>Margen de Gasto Real</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: totalBudgetAct > totalBudgetEst ? 'var(--primary-red)' : '#818cf8' }}>
                    {Math.round((totalBudgetAct / project.totalCost) * 100) || 0}%
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Project Manager Panel */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px' }}>
              <User size={18} style={{ color: 'var(--primary-cyan)' }} />
              Gestión de Actividades (Project Manager: {project.managerName || 'No asignado'})
            </h3>
            
            {(!project.phases || project.phases.length === 0) ? (
               <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No hay fases planificadas.</div>
            ) : (
               <div style={{ display: 'flex', flexDirection: 'column', borderRadius: '8px', border: '1px solid var(--border-glass)', overflow: 'hidden', background: 'rgba(0,0,0,0.1)' }}>
                 {/* Table Header */}
                 <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 2fr) 1fr 1fr 1fr', gap: '15px', padding: '12px 15px', borderBottom: '1px solid var(--border-glass)', background: 'rgba(255,255,255,0.03)', color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 700, letterSpacing: '0.5px' }}>
                    <div>ACTIVIDAD / FASE</div>
                    <div>ESTADO</div>
                    <div>CRONOGRAMA</div>
                    <div>EVIDENCIA RECIENTE</div>
                 </div>
                 
                 {/* Table Body */}
                 {project.phases.map((phase, index) => {
                    const phaseLogs = progressLogs.filter(log => log.phaseId === phase.id).sort((a,b) => new Date(b.uploadDate) - new Date(a.uploadDate));
                    const latestLog = phaseLogs[0];
                    const isLast = index === project.phases.length - 1;
                    
                    return (
                      <div key={phase.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 2fr) 1fr 1fr 1fr', gap: '15px', padding: '15px', borderBottom: isLast ? 'none' : '1px solid rgba(255,255,255,0.03)', alignItems: 'center', transition: 'background 0.2s', ':hover': { background: 'rgba(255,255,255,0.02)' } }}>
                         
                         {/* Actividad */}
                         <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                           <div 
                             style={{ 
                               display: 'flex', 
                               alignItems: 'center', 
                               cursor: (userRole !== 'viewer' && userRole !== 'client') ? 'pointer' : 'default', 
                               marginTop: '2px' 
                             }}
                             onClick={async () => {
                               if (userRole === 'viewer' || userRole === 'client') return;
                               const newProgress = phase.progress === 100 ? 0 : 100;
                               const updatedPhases = (project.phases || []).map(p => p.id === phase.id ? { ...p, progress: newProgress } : p);
                               const { progress: autoProgress, status: autoStatus } = calculateProjectProgressAndStatus(project, updatedPhases);
                               await onUpdate({
                                 ...project,
                                 phases: updatedPhases,
                                 progress: autoProgress,
                                 status: autoStatus
                               });
                             }}
                             title={phase.progress === 100 ? "Marcar como incompleta" : "Marcar como completada (100%)"}
                           >
                             {phase.progress === 100 ? (
                               <CheckSquare size={18} style={{ color: 'var(--primary-teal)' }} />
                             ) : (
                               <div style={{ width: '16px', height: '16px', border: '2px solid var(--text-muted)', borderRadius: '3px' }}></div>
                             )}
                           </div>
                           <div style={{ flex: 1 }}>
                             <div style={{ 
                               fontWeight: 600, 
                               fontSize: '0.95rem',
                               textDecoration: phase.progress === 100 ? 'line-through' : 'none',
                               color: phase.progress === 100 ? 'var(--text-muted)' : 'var(--text-primary)'
                             }}>
                               {phase.name}
                             </div>
                             <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '3px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                               <span><User size={10} /> {project.managerName || 'Sin asignar'}</span>
                               <span style={{ color: 'var(--primary-cyan)', fontWeight: 600 }}>• Avance: {phase.progress || 0}%</span>
                             </div>
                           </div>
                         </div>
                         
                         {/* Estado */}
                         <div>
                           {userRole !== 'viewer' && userRole !== 'client' ? (
                             <button
                               type="button"
                               style={{
                                 background: phase.progress === 100 ? 'rgba(45, 212, 191, 0.15)' : 'rgba(56, 189, 248, 0.15)',
                                 color: phase.progress === 100 ? 'var(--primary-teal)' : 'var(--primary-cyan)',
                                 padding: '4px 10px',
                                 borderRadius: '12px',
                                 fontSize: '0.75rem',
                                 fontWeight: 600,
                                 border: phase.progress === 100 ? '1px solid rgba(45, 212, 191, 0.2)' : '1px solid rgba(56, 189, 248, 0.2)',
                                 cursor: 'pointer'
                               }}
                               onClick={async () => {
                                 const input = window.prompt(`Actualizar porcentaje de avance para "${phase.name}" (0-100):`, phase.progress || 0);
                                 if (input !== null && input.trim() !== '' && !isNaN(input)) {
                                   const val = Math.max(0, Math.min(100, parseInt(input)));
                                   const updatedPhases = (project.phases || []).map(p => p.id === phase.id ? { ...p, progress: val } : p);
                                   const { progress: autoProgress, status: autoStatus } = calculateProjectProgressAndStatus(project, updatedPhases);
                                   await onUpdate({
                                     ...project,
                                     phases: updatedPhases,
                                     progress: autoProgress,
                                     status: autoStatus
                                   });
                                 }
                               }}
                               title="Clic para editar porcentaje de avance"
                             >
                               {phase.progress === 100 ? 'Completada (100%)' : `${phase.progress || 0}% En progreso`}
                             </button>
                           ) : (
                             phase.progress === 100 ? (
                               <span style={{ display: 'inline-block', background: 'rgba(45, 212, 191, 0.15)', color: 'var(--primary-teal)', padding: '4px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 600, border: '1px solid rgba(45, 212, 191, 0.2)' }}>
                                 Completada
                               </span>
                             ) : (
                               <span style={{ display: 'inline-block', background: 'rgba(56, 189, 248, 0.15)', color: 'var(--primary-cyan)', padding: '4px 10px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 600, border: '1px solid rgba(56, 189, 248, 0.2)' }}>
                                 {phase.progress || 0}% En progreso
                               </span>
                             )
                           )}
                         </div>
                         
                         {/* Cronograma */}
                         <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                           <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginBottom: '3px' }}>
                             <Calendar size={12} style={{ color: 'var(--text-muted)' }} />
                             {phase.startDate || 'Pendiente'}
                           </div>
                           <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                             <Calendar size={12} style={{ color: 'var(--text-muted)', opacity: 0 }} />
                             {phase.endDate || 'Pendiente'}
                           </div>
                         </div>
                         
                         {/* Evidencia Reciente */}
                         <div>
                           {latestLog ? (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                                <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }} title={latestLog.description}>
                                  {latestLog.uploadDate} • {latestLog.description.length > 20 ? latestLog.description.substring(0,20)+'...' : latestLog.description}
                                </div>
                                {latestLog.media && latestLog.media.length > 0 && (
                                   <div style={{ display: 'flex', gap: '4px' }}>
                                     {latestLog.media.slice(0, 3).map((m, idx) => (
                                        <div key={idx} style={{ width: '28px', height: '28px', borderRadius: '4px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)' }}>
                                          {m.fileType === 'video' ? (
                                             <video src={m.fileBase64} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                          ) : (
                                             <img src={m.fileBase64} alt="Evidencia" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                          )}
                                        </div>
                                     ))}
                                     {latestLog.media.length > 3 && (
                                        <div style={{ width: '28px', height: '28px', borderRadius: '4px', background: 'rgba(255,255,255,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.65rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                                          +{latestLog.media.length - 3}
                                        </div>
                                     )}
                                   </div>
                                )}
                              </div>
                           ) : (
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>Sin evidencia</span>
                           )}
                         </div>
                         
                      </div>
                    );
                 })}
               </div>
            )}
          </div>

          <div className={isDesign ? "" : "grid-2"}>
            {/* Contacts Panel (Hidden for Design to ensure zero telephone numbers are exposed) */}
            {!isDesign && (
              <div className="glass-panel" style={{ padding: '22px' }}>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px' }}>
                  <Phone size={18} style={{ color: 'var(--primary-cyan)' }} />
                  Contactos de la Obra
                </h3>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '15px' }}>
                {(project.contacts || []).map((contact, idx) => (
                  <div key={contact.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid var(--border-glass)' }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>{contact.name}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>{contact.role} - {contact.phone}</div>
                    </div>
                    {userRole !== 'viewer' && userRole !== 'client' && (
                      <button className="btn-icon" style={{ padding: '5px', color: 'var(--primary-red)' }} onClick={() => handleRemoveContact(contact.id)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {!(project.contacts && project.contacts.length > 0) && (
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No hay contactos adicionales.</div>
                )}
              </div>

              {userRole !== 'viewer' && userRole !== 'client' && (
                showAddContact ? (
                  <form onSubmit={handleAddContact} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px', background: 'rgba(0,0,0,0.2)', padding: '15px', borderRadius: '8px' }}>
                    <input type="text" className="form-control" placeholder="Nombre (Ej. Ferretería El Sol)" value={newContact.name} onChange={(e) => setNewContact({...newContact, name: e.target.value})} required />
                    <div style={{ display: 'flex', gap: '10px' }}>
                      <input type="text" className="form-control" placeholder="Rol/Tipo (Ej. Proveedor)" value={newContact.role} onChange={(e) => setNewContact({...newContact, role: e.target.value})} />
                      <input type="text" className="form-control" placeholder="Teléfono" value={newContact.phone} onChange={(e) => setNewContact({...newContact, phone: e.target.value})} />
                    </div>
                    <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setShowAddContact(false)}>Cancelar</button>
                      <button type="submit" className="btn btn-primary">Guardar</button>
                    </div>
                  </form>
                ) : (
                  <button className="btn btn-secondary" style={{ width: '100%', fontSize: '0.85rem' }} onClick={() => setShowAddContact(true)}>
                    <Plus size={14} /> Agregar Contacto
                  </button>
                )
              )}
            </div>
          )}

            {/* Notes Panel */}
            <div className="glass-panel" style={{ padding: '22px' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '15px' }}>
                <FileText size={18} style={{ color: 'var(--primary-orange)' }} />
                Notas Rápidas
              </h3>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '15px' }}>
                {(project.notes || []).map((note, idx) => (
                  <div key={note.id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', padding: '10px', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', border: '1px solid var(--border-glass)' }}>
                    <div>
                      <div style={{ fontSize: '0.9rem', lineHeight: '1.4' }}>{note.text}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px' }}>{new Date(note.date).toLocaleDateString()}</div>
                    </div>
                    {userRole !== 'viewer' && userRole !== 'client' && (
                      <button className="btn-icon" style={{ padding: '5px', color: 'var(--primary-red)' }} onClick={() => handleRemoveNote(note.id)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                ))}
                {!(project.notes && project.notes.length > 0) && (
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No hay notas guardadas.</div>
                )}
              </div>

              {userRole !== 'viewer' && userRole !== 'client' && (
                showAddNote ? (
                  <form onSubmit={handleAddNote} style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '10px', background: 'rgba(0,0,0,0.2)', padding: '15px', borderRadius: '8px' }}>
                    <textarea className="form-control" placeholder="Escribe una nota rápida..." value={newNote.text} onChange={(e) => setNewNote({text: e.target.value})} required rows="3"></textarea>
                    <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
                      <button type="button" className="btn btn-secondary" onClick={() => setShowAddNote(false)}>Cancelar</button>
                      <button type="submit" className="btn btn-primary">Guardar</button>
                    </div>
                  </form>
                ) : (
                  <button className="btn btn-secondary" style={{ width: '100%', fontSize: '0.85rem' }} onClick={() => setShowAddNote(true)}>
                    <Plus size={14} /> Nueva Nota
                  </button>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. PAYMENTS TAB */}
      {activeTab === 'payments' && (
        <div className="glass-panel animate-fade-in" style={{ padding: '22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '15px' }}>
            <div>
              <h3>Planificación de Formas de Pago</h3>
              <p style={{ fontSize: '0.85rem' }}>Estructura de cobros y facturación convenida con el cliente.</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '15px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                Total Cobrado: <strong style={{ color: 'var(--primary-teal)' }}>{formatCurrency(totalPaid)}</strong> / {formatCurrency(project.totalCost)}
              </span>
              {userRole !== 'viewer' && (
                <button className="btn btn-secondary" onClick={handleOpenEditPaymentPlan} style={{ padding: '8px 14px', fontSize: '0.85rem' }}>
                  Reestructurar Pagos Pendientes
                </button>
              )}
            </div>
          </div>

          {/* 1. DESKTOP VIEW: Table */}
          <div className="table-desktop-view">
            <table className="modern-glass-table">
              <thead>
                <tr>
                  <th>Hito / Descripción</th>
                  <th>%</th>
                  <th>Monto sugerido</th>
                  <th>Fecha Límite</th>
                  <th>Estado</th>
                  <th style={{ textAlign: 'right' }}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {project.paymentPlan.map((pay) => {
                  const isPaid = pay.status === 'paid';
                  const isPartial = pay.status === 'partial';
                  const isOverdue = pay.status === 'pending' && pay.dueDate && pay.dueDate < new Date().toISOString().split('T')[0];

                  const milestonePayments = pay.payments || (pay.status === 'paid' ? [{ id: 'legacy', amount: pay.amount, date: pay.paidDate || pay.dueDate, method: 'Transferencia', files: [] }] : []);
                  const hitoTotalPaid = milestonePayments.reduce((s, p) => s + p.amount, 0);
                  const hitoRemaining = Math.max(0, pay.amount - hitoTotalPaid);

                  return (
                    <tr key={pay.id} style={{ background: isPaid ? 'rgba(16,185,129,0.02)' : isPartial ? 'rgba(245,158,11,0.02)' : 'transparent' }}>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{pay.name}</div>
                        {isPartial && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                            Cobrado: <strong style={{ color: 'var(--primary-teal)' }}>{formatCurrency(hitoTotalPaid)}</strong> | Falta: <strong style={{ color: 'var(--primary-cyan)' }}>{formatCurrency(hitoRemaining)}</strong>
                          </div>
                        )}
                      </td>
                      <td style={{ fontWeight: 600 }}>{pay.percentage}%</td>
                      <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{formatCurrency(pay.amount)}</td>
                      <td style={{ color: isOverdue ? 'var(--primary-red)' : 'var(--text-secondary)' }}>
                        {pay.dueDate || 'Hito de avance'}
                      </td>
                      <td>
                        {isPaid ? (
                          <span className="badge badge-completed" style={{ fontSize: '0.7rem' }}>Cobrado</span>
                        ) : isPartial ? (
                          <span className="badge badge-planning" style={{ fontSize: '0.7rem', background: 'rgba(245, 158, 11, 0.15)', color: '#fde047', borderColor: 'rgba(245, 158, 11, 0.3)' }}>Parcial</span>
                        ) : isOverdue ? (
                          <span className="badge badge-halted" style={{ fontSize: '0.7rem', background: 'rgba(244,63,94,0.15)', color: '#fda4af', borderColor: 'rgba(244,63,94,0.3)' }}>Vencido</span>
                        ) : (
                          <span className="badge badge-planning" style={{ fontSize: '0.7rem' }}>Pendiente</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                          <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px' }} onClick={() => {
                            setNewPayment({
                              id: null,
                              amount: hitoRemaining > 0 ? hitoRemaining.toString() : '',
                              date: new Date().toISOString().split('T')[0],
                              method: 'Transferencia',
                              chequera: '',
                              files: []
                            });
                            setShowNewChequeraInputHito(false);
                            setNewChequeraNameHito('');
                            setShowHitoPayments(pay);
                          }}>
                            <Eye size={12} /> {userRole === 'viewer' ? 'Ver Cobros' : 'Gestionar Cobros'}
                          </button>
                          {isPaid && (
                            <button className="btn btn-primary" style={{ padding: '6px 12px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '4px' }} onClick={() => setShowReceipt(pay)}>
                              <Printer size={12} /> Recibo
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 2. MOBILE VIEW: Responsive Milestone Cards */}
          <div className="table-mobile-cards">
            {project.paymentPlan.map((pay) => {
              const isPaid = pay.status === 'paid';
              const isPartial = pay.status === 'partial';
              const isOverdue = pay.status === 'pending' && pay.dueDate && pay.dueDate < new Date().toISOString().split('T')[0];

              const milestonePayments = pay.payments || (pay.status === 'paid' ? [{ id: 'legacy', amount: pay.amount, date: pay.paidDate || pay.dueDate, method: 'Transferencia', files: [] }] : []);
              const hitoTotalPaid = milestonePayments.reduce((s, p) => s + p.amount, 0);
              const hitoRemaining = Math.max(0, pay.amount - hitoTotalPaid);

              return (
                <div key={pay.id} className="payment-milestone-card" style={{ 
                  borderLeft: isPaid ? '4px solid #10b981' : isPartial ? '4px solid #f59e0b' : isOverdue ? '4px solid #f43f5e' : '4px solid var(--border-glass)'
                }}>
                  <div className="payment-milestone-header">
                    <div>
                      <div className="payment-milestone-title">{pay.name}</div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        Vence: <strong style={{ color: isOverdue ? 'var(--primary-red)' : 'var(--text-secondary)' }}>{pay.dueDate || 'Hito de avance'}</strong>
                      </div>
                    </div>
                    <div>
                      {isPaid ? (
                        <span className="badge badge-completed" style={{ fontSize: '0.7rem' }}>Cobrado</span>
                      ) : isPartial ? (
                        <span className="badge badge-planning" style={{ fontSize: '0.7rem', background: 'rgba(245, 158, 11, 0.15)', color: '#fde047', borderColor: 'rgba(245, 158, 11, 0.3)' }}>Parcial</span>
                      ) : isOverdue ? (
                        <span className="badge badge-halted" style={{ fontSize: '0.7rem', background: 'rgba(244,63,94,0.15)', color: '#fda4af', borderColor: 'rgba(244,63,94,0.3)' }}>Vencido</span>
                      ) : (
                        <span className="badge badge-planning" style={{ fontSize: '0.7rem' }}>Pendiente</span>
                      )}
                    </div>
                  </div>

                  <div className="payment-milestone-details">
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase' }}>Porcentaje</span>
                      <strong style={{ fontSize: '0.95rem', color: 'var(--primary-cyan)' }}>{pay.percentage}%</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase' }}>Monto Sugerido</span>
                      <strong style={{ fontSize: '0.95rem' }}>{formatCurrency(pay.amount)}</strong>
                    </div>
                    {isPartial && (
                      <>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase' }}>Cobrado</span>
                          <strong style={{ color: 'var(--primary-teal)' }}>{formatCurrency(hitoTotalPaid)}</strong>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.72rem', textTransform: 'uppercase' }}>Falta</span>
                          <strong style={{ color: 'var(--primary-cyan)' }}>{formatCurrency(hitoRemaining)}</strong>
                        </div>
                      </>
                    )}
                  </div>

                  <div className="payment-milestone-actions">
                    <button className="btn btn-secondary" style={{ padding: '8px 12px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '6px' }} onClick={() => {
                      setNewPayment({
                        id: null,
                        amount: hitoRemaining > 0 ? hitoRemaining.toString() : '',
                        date: new Date().toISOString().split('T')[0],
                        method: 'Transferencia',
                        chequera: '',
                        files: []
                      });
                      setShowNewChequeraInputHito(false);
                      setNewChequeraNameHito('');
                      setShowHitoPayments(pay);
                    }}>
                      <Eye size={14} /> {userRole === 'viewer' ? 'Ver Cobros' : 'Gestionar Cobros'}
                    </button>
                    {isPaid && (
                      <button className="btn btn-primary" style={{ padding: '8px 12px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '6px' }} onClick={() => setShowReceipt(pay)}>
                        <Printer size={14} /> Recibo
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. BUDGET & EXPENSES TAB */}
      {activeTab === 'budget' && (
        <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
          <div className="glass-panel project-detail-panel">
            <div className="budget-header-bar">
              <div className="budget-header-title">
                <h3>Presupuesto y Ejecución de Egresos</h3>
                <p>Control y balance de insumos, materiales y mano de obra.</p>
              </div>
              {userRole !== 'viewer' && (
                <div className="budget-btn-group">
                  <button className="btn btn-secondary" onClick={() => { setEditingBudgetItemIndex(null); setNewBudgetItem({ name: '', estimated: '', category: 'materials', personnelId: '' }); setCalcPercentage(''); setShowAddBudgetItem(true); }}>
                    <Plus size={16} /> Agregar Renglón
                  </button>
                  <button className="btn btn-primary" onClick={() => { 
                    setEditingExpenseId(null); 
                    const firstBudgetItem = project.budgetItems[0];
                    setExpenseData(prev => ({
                      description: '',
                      categoryIndex: 0,
                      amount: '',
                      date: new Date().toISOString().split('T')[0],
                      personnelId: firstBudgetItem?.personnelId || '',
                      receiptBase64: '',
                      chequera: prev.chequera || ''
                    }));
                    setShowNewChequeraInput(false);
                    setNewChequeraName('');
                    setExpensePercentage(''); 
                    setShowAddExpense(true); 
                  }}>
                    <Plus size={16} /> Registrar Compra / Gasto
                  </button>
                </div>
              )}
            </div>

            {/* Budget list comparison */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '15px', marginBottom: '15px' }}>
              {project.budgetItems.map((item, idx) => {
                const itemExpenses = transactions.filter(t => transactionBelongsToBudgetItem(t, item));
                const spentFromExpenses = itemExpenses.reduce((sum, exp) => sum + (exp.amount || 0), 0);
                const currentActual = itemExpenses.length > 0 ? spentFromExpenses : (item.actual || 0);
                const diff = item.estimated - currentActual;
                const percent = item.estimated > 0 ? Math.round((currentActual / item.estimated) * 100) : 0;
                let colorBar = 'var(--primary-cyan)';
                if (percent > 90 && percent <= 100) colorBar = 'var(--primary-orange)';
                if (percent > 100) colorBar = 'var(--primary-red)';

                return (
                  <div key={item.id || idx} className="budget-item-card">
                    <div className="budget-item-header">
                      <div className="budget-item-info">
                        <div className="budget-item-tags">
                          <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>
                            {item.category === 'materials' ? 'Materiales' : item.category === 'labor' ? 'Mano de Obra' : 'Licencias/Otros'}
                          </span>
                          {(() => {
                            if (item.personnelId && personnel && personnel.length > 0) {
                              const p = personnel.find(person => person.id === item.personnelId);
                              if (p) {
                                return (
                                  <span style={{ fontSize: '0.72rem', fontWeight: 500, color: 'var(--primary-cyan)', background: 'rgba(6,182,212,0.08)', padding: '2px 8px', borderRadius: '12px', border: '1px solid rgba(6,182,212,0.15)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    👤 {p.name}
                                  </span>
                                );
                              }
                            }
                            return null;
                          })()}
                          {userRole !== 'viewer' && (
                            <div style={{ display: 'inline-flex', gap: '6px', alignItems: 'center', marginLeft: 'auto' }}>
                              <button
                                type="button"
                                className="budget-action-btn"
                                style={{ color: 'var(--primary-cyan)' }}
                                onClick={() => handleOpenEditBudgetItem(idx)}
                                title="Editar renglón presupuestario"
                              >
                                <Edit3 size={13} />
                              </button>
                              <button
                                type="button"
                                className="budget-action-btn"
                                style={{ color: 'var(--primary-red)' }}
                                onClick={() => handleRemoveBudgetItem(idx)}
                                title="Eliminar renglón presupuestario"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                        <h4 className="budget-item-title">
                          {item.name}
                        </h4>
                      </div>
                      <div className="budget-item-metrics">
                        <span className="budget-item-spent">
                          Gastado: <strong style={{ color: currentActual > item.estimated ? 'var(--primary-red)' : 'var(--text-primary)' }}>{formatCurrency(currentActual)}</strong> / {formatCurrency(item.estimated)}
                        </span>
                        <div className="budget-item-diff" style={{ color: diff >= 0 ? '#10b981' : '#f43f5e' }}>
                          {diff >= 0 ? `Disponible: ${formatCurrency(diff)}` : `Excedido por: ${formatCurrency(Math.abs(diff))}`}
                        </div>
                      </div>
                    </div>
                    {/* Progress Slider Bar */}
                    <div className="progress-bar-container" style={{ margin: '0 0 5px 0' }}>
                      <div className="progress-bar-fill" style={{ width: `${Math.min(percent, 100)}%`, background: colorBar }}></div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      <span>Ejecución del renglón</span>
                      <span style={{ fontWeight: 700 }}>{percent}%</span>
                    </div>

                    {/* Gastos asociados a este renglón - Fijo sin acordeón */}
                    {itemExpenses.length > 0 && (
                      <div style={{ marginTop: '12px', borderTop: '1px dashed var(--border-glass)', paddingTop: '10px', width: '100%' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                          <Receipt size={13} style={{ color: 'var(--primary-cyan)' }} />
                          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                            Gastos registrados en este renglón ({itemExpenses.length}):
                          </span>
                        </div>

                        <div className="budget-expenses-list">
                          {itemExpenses.map((exp) => {
                            const descParts = exp.description.split(' || ');
                            const rawDisplay = descParts[1] 
                              ? descParts[1].replace('Compra: ', '').replace(` (Obra: ${project.name})`, '')
                              : exp.description;
                            const displayDesc = rawDisplay.replace(/ \[Pagado a: .*?\]/, '');
                            return (
                              <div key={exp.id} className="budget-expense-row">
                                <div className="budget-expense-info">
                                  <span className="budget-expense-desc">{displayDesc}</span>
                                  <div className="budget-expense-meta">
                                    <span>📅 {exp.date}</span>
                                    {exp.personnelName && (
                                      <span style={{ color: 'var(--primary-teal)', fontWeight: 600 }}>👤 {exp.personnelName}</span>
                                    )}
                                  </div>
                                </div>
                                <div className="budget-expense-actions-bar">
                                  <span className="budget-expense-amount">{formatCurrency(exp.amount)}</span>
                                  <div className="budget-expense-buttons">
                                    <button 
                                      type="button" 
                                      className="budget-action-btn"
                                      style={{ color: 'var(--primary-orange)' }}
                                      onClick={() => setShowExpenseReceipt(exp)}
                                      title="Imprimir comprobante de egreso"
                                    >
                                      <Printer size={13} />
                                    </button>
                                    <button 
                                      type="button" 
                                      className="budget-action-btn"
                                      style={{ color: exp.receiptBase64 ? 'var(--primary-cyan)' : 'var(--text-secondary)' }}
                                      onClick={() => setViewingExpense({ expense: exp, budgetItemIdx: idx })}
                                      title="Ver detalle del gasto y comprobante"
                                    >
                                      <Eye size={13} />
                                    </button>
                                    {userRole !== 'viewer' && (
                                      <>
                                        <button 
                                          type="button" 
                                          className="budget-action-btn"
                                          style={{ color: 'var(--primary-cyan)' }}
                                          onClick={() => handleOpenEditExpense(exp, idx)}
                                          title="Editar gasto"
                                        >
                                          <Edit3 size={13} />
                                        </button>
                                        <button 
                                          type="button" 
                                          className="budget-action-btn"
                                          style={{ color: 'var(--primary-red)' }}
                                          onClick={() => handleDeleteExpense(exp, idx)}
                                          title="Eliminar gasto"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* CONSOLIDATED RESPONSIVE EXPENSES SECTION */}
            {(() => {
              const allProjectExpenses = transactions.filter(t => {
                if (String(t.projectId) !== String(project.id) || (t.type !== 'expense' && t.type !== 'inventory_allocation')) return false;
                if (t.description?.startsWith('[CANCELADO]') || t.description?.startsWith('[ANULADO]') || !t.amount) return false;
                return true;
              });

              // Financial calculations: Real vs Expected
              const projectIncomeTx = transactions.filter(t => 
                String(t.projectId) === String(project.id) && 
                t.type === 'income' && 
                !t.description?.startsWith('[CANCELADO]') && 
                !t.description?.startsWith('[ANULADO]')
              );
              const incomeTxTotal = projectIncomeTx.reduce((s, t) => s + (t.amount || 0), 0);
              const realIncome = Math.max(totalPaid, incomeTxTotal);
              const realExpense = allProjectExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);
              const realDiff = realIncome - realExpense;
              const realMarginPercent = realIncome > 0 ? ((realDiff / realIncome) * 100).toFixed(1) : '0';

              const expectedIncome = project.totalCost || 0;
              const expectedExpense = totalBudgetEst || 0;
              const expectedDiff = expectedIncome - expectedExpense;
              const expectedMarginPercent = expectedIncome > 0 ? ((expectedDiff / expectedIncome) * 100).toFixed(1) : '0';

              const contractVsExpenseDiff = expectedIncome - realExpense;
              const contractMarginPercent = expectedIncome > 0 ? ((contractVsExpenseDiff / expectedIncome) * 100).toFixed(1) : '0';

              const unclassifiedExpenses = allProjectExpenses.filter(t => 
                !project.budgetItems.some(item => transactionBelongsToBudgetItem(t, item))
              );

              const assignedExpenses = allProjectExpenses.filter(t => 
                project.budgetItems.some(item => transactionBelongsToBudgetItem(t, item))
              );

              // Filter by selection
              let filteredExpenses = allProjectExpenses;
              if (expenseFilter === 'assigned') {
                filteredExpenses = assignedExpenses;
              } else if (expenseFilter === 'unassigned') {
                filteredExpenses = unclassifiedExpenses;
              }

              // Filter by month
              if (expenseMonthFilter) {
                filteredExpenses = filteredExpenses.filter(exp => (exp.date || '').startsWith(expenseMonthFilter));
              }

              // Filter by dates
              if (expenseStartDate) {
                filteredExpenses = filteredExpenses.filter(exp => (exp.date || '') >= expenseStartDate);
              }
              if (expenseEndDate) {
                filteredExpenses = filteredExpenses.filter(exp => (exp.date || '') <= expenseEndDate);
              }

              // Filter by personnel
              if (expensePersonnelFilter !== 'all') {
                filteredExpenses = filteredExpenses.filter(exp => {
                  const pName = (exp.personnelName || '').trim().toLowerCase();
                  const target = expensePersonnelFilter.trim().toLowerCase();
                  if (exp.personnelId && String(exp.personnelId).toLowerCase() === target) return true;
                  if (pName && pName === target) return true;
                  const matched = (personnel || []).find(p => String(p.id).toLowerCase() === target);
                  if (matched && matched.name.trim().toLowerCase() === pName) return true;
                  return false;
                });
              }

              // Filter by chequera / caja
              if (expenseChequeraFilter !== 'all') {
                if (expenseChequeraFilter === 'unassigned') {
                  filteredExpenses = filteredExpenses.filter(exp => !extractChequera(exp));
                } else {
                  const target = expenseChequeraFilter.toLowerCase();
                  filteredExpenses = filteredExpenses.filter(exp => 
                    (extractChequera(exp) || '').toLowerCase() === target
                  );
                }
              }

              // Organizar / Ordenar por fecha
              filteredExpenses = [...filteredExpenses].sort((a, b) => {
                const dateA = a.date || '';
                const dateB = b.date || '';
                if (expenseDateOrder === 'asc') {
                  return dateA.localeCompare(dateB);
                } else {
                  return dateB.localeCompare(dateA);
                }
              });

              // Build unique personnel options for filter dropdown
              const uniquePersonnelOptions = [];
              const seenPersonnel = new Set();
              (personnel || []).forEach(p => {
                if (p.name && !seenPersonnel.has(p.name.trim().toLowerCase())) {
                  seenPersonnel.add(p.name.trim().toLowerCase());
                  uniquePersonnelOptions.push({ value: p.id || p.name, label: p.name });
                }
              });
              allProjectExpenses.forEach(exp => {
                if (exp.personnelName && !seenPersonnel.has(exp.personnelName.trim().toLowerCase())) {
                  seenPersonnel.add(exp.personnelName.trim().toLowerCase());
                  uniquePersonnelOptions.push({ value: exp.personnelName, label: exp.personnelName });
                }
              });

              const filteredTotal = filteredExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
                  
                  {/* ========================================================= */}
                  {/* RESUMEN FINANCIERO: VALORES REALES Y VALORES ESPERADOS    */}
                  {/* ========================================================= */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', width: '100%' }}>
                    
                    {/* FILA 1: VALORES REALES (A LA FECHA) */}
                    <div className="glass-panel" style={{
                      padding: '16px 20px',
                      borderRadius: '14px',
                      background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(6, 182, 212, 0.05) 100%)',
                      border: '1px solid rgba(16, 185, 129, 0.25)',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.15)'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981', boxShadow: '0 0 8px #10b981' }}></div>
                          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            Valores Reales a la Fecha (Flujo de Caja Ejecutado)
                          </span>
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          Dinero efectivamente cobrado vs. gastado en obra
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                        {/* Ingreso Real */}
                        <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '12px', padding: '12px 16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: '#10b981' }}>●</span> Ingreso Real
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#34d399', marginTop: '4px' }}>
                            {formatCurrency(realIncome)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Total cobrado al cliente
                          </div>
                        </div>

                        {/* Egreso Real */}
                        <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(244, 63, 94, 0.2)', borderRadius: '12px', padding: '12px 16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: '#f43f5e' }}>●</span> Egreso Real
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#fda4af', marginTop: '4px' }}>
                            {formatCurrency(realExpense)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Total compras y pagos de obra
                          </div>
                        </div>

                        {/* Diferencia Real */}
                        <div style={{
                          background: realDiff >= 0 ? 'rgba(16, 185, 129, 0.08)' : 'rgba(244, 63, 94, 0.08)',
                          border: `1px solid ${realDiff >= 0 ? 'rgba(16, 185, 129, 0.35)' : 'rgba(244, 63, 94, 0.35)'}`,
                          borderRadius: '12px',
                          padding: '12px 16px'
                        }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: realDiff >= 0 ? '#10b981' : '#f43f5e' }}>⚖️</span> Diferencia Real (Margen)
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: realDiff >= 0 ? '#34d399' : '#f87171', marginTop: '4px' }}>
                            {realDiff >= 0 ? `+${formatCurrency(realDiff)}` : formatCurrency(realDiff)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: realDiff >= 0 ? '#6ee7b7' : '#fda4af', marginTop: '2px' }}>
                            {realDiff >= 0 ? `Superávit a favor (${realMarginPercent}%)` : `Déficit temporal (${realMarginPercent}%)`}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* FILA 2: VALORES ESPERADOS (PROYECTADOS / CONTRATO) */}
                    <div className="glass-panel" style={{
                      padding: '16px 20px',
                      borderRadius: '14px',
                      background: 'linear-gradient(135deg, rgba(6, 182, 212, 0.05) 0%, rgba(59, 130, 246, 0.05) 100%)',
                      border: '1px solid rgba(6, 182, 212, 0.25)',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.15)'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: 'var(--primary-cyan)', boxShadow: '0 0 8px var(--primary-cyan)' }}></div>
                          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#67e8f9', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            Valores Esperados (Presupuesto y Contrato Proyectado)
                          </span>
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          Presupuesto pactado de venta vs. costo proyectado
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                        {/* Ingreso Esperado */}
                        <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(6, 182, 212, 0.2)', borderRadius: '12px', padding: '12px 16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: 'var(--primary-cyan)' }}>●</span> Ingreso Esperado
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--primary-cyan)', marginTop: '4px' }}>
                            {formatCurrency(expectedIncome)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Valor total del contrato
                          </div>
                        </div>

                        {/* Egreso Esperado */}
                        <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(245, 158, 11, 0.2)', borderRadius: '12px', padding: '12px 16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: '#f59e0b' }}>●</span> Egreso Esperado
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#fbbf24', marginTop: '4px' }}>
                            {formatCurrency(expectedExpense)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Costo total presupuestado
                          </div>
                        </div>

                        {/* Diferencia Esperada */}
                        <div style={{
                          background: expectedDiff >= 0 ? 'rgba(6, 182, 212, 0.08)' : 'rgba(244, 63, 94, 0.08)',
                          border: `1px solid ${expectedDiff >= 0 ? 'rgba(6, 182, 212, 0.35)' : 'rgba(244, 63, 94, 0.35)'}`,
                          borderRadius: '12px',
                          padding: '12px 16px'
                        }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: expectedDiff >= 0 ? 'var(--primary-cyan)' : '#f43f5e' }}>📊</span> Diferencia Esperada (Utilidad)
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: expectedDiff >= 0 ? '#67e8f9' : '#f87171', marginTop: '4px' }}>
                            {expectedDiff >= 0 ? `+${formatCurrency(expectedDiff)}` : formatCurrency(expectedDiff)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: expectedDiff >= 0 ? '#a5f3fc' : '#fda4af', marginTop: '2px' }}>
                            {expectedDiff >= 0 ? `Ganancia proyectada (${expectedMarginPercent}%)` : `Pérdida proyectada (${expectedMarginPercent}%)`}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* FILA 3: COMPARATIVA INGRESO ESPERADO VS EGRESO REAL */}
                    <div className="glass-panel" style={{
                      padding: '16px 20px',
                      borderRadius: '14px',
                      background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.05) 0%, rgba(59, 130, 246, 0.05) 100%)',
                      border: '1px solid rgba(168, 85, 247, 0.25)',
                      boxShadow: '0 4px 20px rgba(0,0,0,0.15)'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#a855f7', boxShadow: '0 0 8px #a855f7' }}></div>
                          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#c084fc', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                            Comparativa: Ingreso Esperado vs. Egreso Real (Margen Contrato)
                          </span>
                        </div>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          Presupuesto total del contrato frente a lo efectivamente gastado a la fecha
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
                        {/* Ingreso Esperado */}
                        <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(168, 85, 247, 0.2)', borderRadius: '12px', padding: '12px 16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: '#a855f7' }}>●</span> Ingreso Esperado
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#c084fc', marginTop: '4px' }}>
                            {formatCurrency(expectedIncome)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Contrato total pactado
                          </div>
                        </div>

                        {/* Egreso Real */}
                        <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid rgba(244, 63, 94, 0.2)', borderRadius: '12px', padding: '12px 16px' }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: '#f43f5e' }}>●</span> Egreso Real
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#fda4af', marginTop: '4px' }}>
                            {formatCurrency(realExpense)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Gastos ejecutados a la fecha
                          </div>
                        </div>

                        {/* Diferencia */}
                        <div style={{
                          background: contractVsExpenseDiff >= 0 ? 'rgba(168, 85, 247, 0.08)' : 'rgba(244, 63, 94, 0.08)',
                          border: `1px solid ${contractVsExpenseDiff >= 0 ? 'rgba(168, 85, 247, 0.35)' : 'rgba(244, 63, 94, 0.35)'}`,
                          borderRadius: '12px',
                          padding: '12px 16px'
                        }}>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ color: contractVsExpenseDiff >= 0 ? '#a855f7' : '#f43f5e' }}>💰</span> Diferencia (Margen Contrato)
                          </div>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: contractVsExpenseDiff >= 0 ? '#d8b4fe' : '#f87171', marginTop: '4px' }}>
                            {contractVsExpenseDiff >= 0 ? `+${formatCurrency(contractVsExpenseDiff)}` : formatCurrency(contractVsExpenseDiff)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: contractVsExpenseDiff >= 0 ? '#e9d5ff' : '#fda4af', marginTop: '2px' }}>
                            {contractVsExpenseDiff >= 0 ? `Saldo disponible (${contractMarginPercent}%)` : `Presupuesto sobrepasado (${contractMarginPercent}%)`}
                          </div>
                        </div>
                      </div>
                    </div>

                  </div>

                  {/* ========================================================= */}
                  {/* TABLA Y REGISTRO DE GASTOS DE OBRA                       */}
                  {/* ========================================================= */}
                  <div className="glass-panel project-detail-panel" style={{ borderRadius: '14px', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
                    {/* Header & Metrics */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                      <div>
                        <h4 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
                          <Receipt size={18} style={{ color: 'var(--primary-cyan)' }} />
                          Tabla y Registro de Gastos de Obra
                          <span className="badge" style={{ fontSize: '0.72rem', background: 'rgba(6, 182, 212, 0.12)', color: 'var(--primary-cyan)' }}>
                            {allProjectExpenses.length} registrados
                          </span>
                        </h4>
                        <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px', marginBottom: 0 }}>
                          Listado completo, auditable y filtrable de todos los egresos y compras de insumos/personal de esta obra.
                        </p>
                      </div>

                      <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Total Filtrado</span>
                        <span style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--primary-cyan)' }}>{formatCurrency(filteredTotal)}</span>
                      </div>
                    </div>

                    {/* Warning banner if there are unclassified expenses */}
                    {unclassifiedExpenses.length > 0 && expenseFilter !== 'unassigned' && (
                      <div style={{ 
                        background: 'rgba(245, 158, 11, 0.08)', 
                        border: '1px solid rgba(245, 158, 11, 0.25)', 
                        borderRadius: '10px', 
                        padding: '10px 14px', 
                        marginBottom: '16px',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px'
                      }}>
                        <div style={{ fontSize: '0.82rem', color: '#fde047', display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span>⚠️</span>
                          <span>Hay <strong>{unclassifiedExpenses.length}</strong> gasto(s) sin asignar a un renglón presupuestario.</span>
                        </div>
                        <button 
                          type="button" 
                          className="btn btn-secondary" 
                          style={{ padding: '4px 10px', fontSize: '0.75rem', borderColor: 'rgba(245, 158, 11, 0.4)', color: '#fbbf24' }}
                          onClick={() => setExpenseFilter('unassigned')}
                        >
                          Ver gastos sin clasificar
                        </button>
                      </div>
                    )}

                    {/* Filters Toolbar: Fechas, Personal, Chequeras, Pills */}
                    <div className="expenses-section-toolbar" style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                      
                      {/* Top Row: Fechas, Personal, Chequeras, Pills */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                        {/* Filtro de Fechas */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', background: 'rgba(0, 0, 0, 0.25)', padding: '5px 10px', borderRadius: '12px', border: '1px solid var(--border-glass)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>📅 Desde:</span>
                            <input 
                              type="date"
                              value={expenseStartDate}
                              onChange={(e) => {
                                setExpenseStartDate(e.target.value);
                                if (expenseMonthFilter) setExpenseMonthFilter('');
                              }}
                              style={{
                                padding: '4px 8px',
                                fontSize: '0.78rem',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.04)',
                                border: '1px solid var(--border-glass)',
                                color: 'var(--text-primary)'
                              }}
                            />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Hasta:</span>
                            <input 
                              type="date"
                              value={expenseEndDate}
                              onChange={(e) => {
                                setExpenseEndDate(e.target.value);
                                if (expenseMonthFilter) setExpenseMonthFilter('');
                              }}
                              style={{
                                padding: '4px 8px',
                                fontSize: '0.78rem',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.04)',
                                border: '1px solid var(--border-glass)',
                                color: 'var(--text-primary)'
                              }}
                            />
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', borderLeft: '1px solid var(--border-glass)', paddingLeft: '6px' }}>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>🗓️ Mes:</span>
                            <input 
                              type="month"
                              value={expenseMonthFilter}
                              onChange={(e) => {
                                setExpenseMonthFilter(e.target.value);
                                if (e.target.value) {
                                  setExpenseStartDate('');
                                  setExpenseEndDate('');
                                }
                              }}
                              style={{
                                padding: '4px 8px',
                                fontSize: '0.78rem',
                                borderRadius: '8px',
                                background: 'rgba(255, 255, 255, 0.04)',
                                border: '1px solid var(--border-glass)',
                                color: 'var(--text-primary)'
                              }}
                            />
                          </div>
                          {(expenseStartDate || expenseEndDate || expenseMonthFilter) && (
                            <button
                              type="button"
                              onClick={() => { setExpenseStartDate(''); setExpenseEndDate(''); setExpenseMonthFilter(''); }}
                              style={{
                                background: 'rgba(244, 63, 94, 0.12)',
                                border: '1px solid rgba(244, 63, 94, 0.3)',
                                color: '#fda4af',
                                fontSize: '0.72rem',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                cursor: 'pointer',
                                fontWeight: 600
                              }}
                              title="Limpiar fechas y mes"
                            >
                              ✕ Limpiar
                            </button>
                          )}
                        </div>

                        {/* Filtro de Personal */}
                        <select
                          value={expensePersonnelFilter}
                          onChange={(e) => setExpensePersonnelFilter(e.target.value)}
                          style={{
                            padding: '7px 12px',
                            fontSize: '0.8rem',
                            borderRadius: '12px',
                            background: 'rgba(0,0,0,0.35)',
                            border: '1px solid var(--border-glass)',
                            color: expensePersonnelFilter !== 'all' ? 'var(--primary-cyan)' : 'var(--text-secondary)',
                            fontWeight: expensePersonnelFilter !== 'all' ? 700 : 400,
                            cursor: 'pointer'
                          }}
                        >
                          <option value="all">👤 Todo el personal / proveedores</option>
                          {uniquePersonnelOptions.map((opt, idx) => (
                            <option key={idx} value={opt.value}>👤 {opt.label}</option>
                          ))}
                        </select>

                        {/* Filter by Chequera / Caja */}
                        <select
                          value={expenseChequeraFilter}
                          onChange={(e) => setExpenseChequeraFilter(e.target.value)}
                          style={{
                            padding: '7px 12px',
                            fontSize: '0.8rem',
                            borderRadius: '12px',
                            background: 'rgba(0,0,0,0.35)',
                            border: '1px solid var(--border-glass)',
                            color: expenseChequeraFilter !== 'all' ? '#60a5fa' : 'var(--text-secondary)',
                            fontWeight: expenseChequeraFilter !== 'all' ? 700 : 400,
                            cursor: 'pointer'
                          }}
                        >
                          <option value="all">🏦 Todas las chequeras ({allProjectExpenses.length})</option>
                          <option value="unassigned">⚠️ Sin Asignar ({allProjectExpenses.filter(e => !extractChequera(e)).length})</option>
                          {chequerasList.map((ch, idx) => {
                            const count = allProjectExpenses.filter(e => (extractChequera(e) || '').toLowerCase() === ch.toLowerCase()).length;
                            return (
                              <option key={idx} value={ch}>🏦 {ch} ({count})</option>
                            );
                          })}
                        </select>

                        {/* Filter Pills */}
                        <div className="expenses-filter-pills" style={{ display: 'flex', gap: '6px' }}>
                          <button 
                            type="button" 
                            className={`filter-pill-btn ${expenseFilter === 'all' ? 'active' : ''}`}
                            onClick={() => setExpenseFilter('all')}
                          >
                            Todos ({allProjectExpenses.length})
                          </button>
                          <button 
                            type="button" 
                            className={`filter-pill-btn ${expenseFilter === 'assigned' ? 'active' : ''}`}
                            onClick={() => setExpenseFilter('assigned')}
                          >
                            Asignados ({assignedExpenses.length})
                          </button>
                          {unclassifiedExpenses.length > 0 && (
                            <button 
                              type="button" 
                              className={`filter-pill-btn ${expenseFilter === 'unassigned' ? 'active' : ''}`}
                              style={{ borderColor: 'rgba(245, 158, 11, 0.4)', color: expenseFilter === 'unassigned' ? '#fbbf24' : 'var(--text-secondary)' }}
                              onClick={() => setExpenseFilter('unassigned')}
                            >
                              ⚠️ Sin Clasificar ({unclassifiedExpenses.length})
                            </button>
                          )}
                        </div>
                      </div>

                      {/* JUSTO DEBAJO DE FECHAS: ORGANIZAR POR FECHA */}
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        flexWrap: 'wrap',
                        padding: '6px 12px',
                        background: 'rgba(0, 0, 0, 0.15)',
                        borderRadius: '10px',
                        border: '1px solid var(--border-glass)',
                        width: 'fit-content'
                      }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                          ↕️ Organizar por fecha:
                        </span>
                        <button
                          type="button"
                          onClick={() => setExpenseDateOrder('desc')}
                          style={{
                            padding: '4px 10px',
                            fontSize: '0.74rem',
                            borderRadius: '6px',
                            border: expenseDateOrder === 'desc' ? '1.5px solid var(--primary-cyan)' : '1px solid var(--border-glass)',
                            background: expenseDateOrder === 'desc' ? 'rgba(255, 109, 0, 0.18)' : 'rgba(255, 255, 255, 0.04)',
                            color: expenseDateOrder === 'desc' ? 'var(--primary-cyan)' : 'var(--text-secondary)',
                            fontWeight: expenseDateOrder === 'desc' ? 700 : 500,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            transition: 'var(--transition-smooth)'
                          }}
                          title="Ver los gastos más recientes primero"
                        >
                          <span>⬇️ Más recientes primero</span>
                          {expenseDateOrder === 'desc' && <span style={{ fontSize: '0.65rem' }}>●</span>}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpenseDateOrder('asc')}
                          style={{
                            padding: '4px 10px',
                            fontSize: '0.74rem',
                            borderRadius: '6px',
                            border: expenseDateOrder === 'asc' ? '1.5px solid var(--primary-cyan)' : '1px solid var(--border-glass)',
                            background: expenseDateOrder === 'asc' ? 'rgba(255, 109, 0, 0.18)' : 'rgba(255, 255, 255, 0.04)',
                            color: expenseDateOrder === 'asc' ? 'var(--primary-cyan)' : 'var(--text-secondary)',
                            fontWeight: expenseDateOrder === 'asc' ? 700 : 500,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            transition: 'var(--transition-smooth)'
                          }}
                          title="Ver los gastos más antiguos primero"
                        >
                          <span>⬆️ Más antiguas primero</span>
                          {expenseDateOrder === 'asc' && <span style={{ fontSize: '0.65rem' }}>●</span>}
                        </button>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginLeft: '6px', borderLeft: '1px solid var(--border-glass)', paddingLeft: '8px' }}>
                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Atajos:</span>
                          <button
                            type="button"
                            onClick={() => {
                              const now = new Date();
                              const yr = now.getFullYear();
                              const mo = String(now.getMonth() + 1).padStart(2, '0');
                              setExpenseMonthFilter(`${yr}-${mo}`);
                              setExpenseStartDate('');
                              setExpenseEndDate('');
                            }}
                            style={{
                              padding: '2px 8px',
                              fontSize: '0.7rem',
                              borderRadius: '5px',
                              border: expenseMonthFilter && expenseMonthFilter === `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}` ? '1px solid var(--primary-cyan)' : '1px solid var(--border-glass)',
                              background: 'rgba(255, 255, 255, 0.03)',
                              color: 'var(--text-secondary)',
                              cursor: 'pointer'
                            }}
                          >
                            Este mes
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const now = new Date();
                              now.setMonth(now.getMonth() - 1);
                              const yr = now.getFullYear();
                              const mo = String(now.getMonth() + 1).padStart(2, '0');
                              setExpenseMonthFilter(`${yr}-${mo}`);
                              setExpenseStartDate('');
                              setExpenseEndDate('');
                            }}
                            style={{
                              padding: '2px 8px',
                              fontSize: '0.7rem',
                              borderRadius: '5px',
                              border: '1px solid var(--border-glass)',
                              background: 'rgba(255, 255, 255, 0.03)',
                              color: 'var(--text-secondary)',
                              cursor: 'pointer'
                            }}
                          >
                            Mes anterior
                          </button>
                          {(expenseStartDate || expenseEndDate || expenseMonthFilter) && (
                            <button
                              type="button"
                              onClick={() => { setExpenseStartDate(''); setExpenseEndDate(''); setExpenseMonthFilter(''); }}
                              style={{
                                padding: '2px 8px',
                                fontSize: '0.7rem',
                                borderRadius: '5px',
                                border: '1px solid rgba(244, 63, 94, 0.3)',
                                background: 'rgba(244, 63, 94, 0.08)',
                                color: '#fda4af',
                                cursor: 'pointer',
                                fontWeight: 600
                              }}
                            >
                              Ver todos
                            </button>
                          )}
                        </div>
                      </div>

                    </div>

                  {/* EXPENSES LISTING */}
                  {filteredExpenses.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '30px 15px', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                      {allProjectExpenses.length === 0 ? (
                        <>
                          <Receipt size={36} style={{ marginBottom: '8px', opacity: 0.4 }} />
                          <p style={{ margin: 0, fontWeight: 500, color: 'var(--text-primary)' }}>No hay gastos registrados en esta obra.</p>
                          <p style={{ fontSize: '0.78rem', margin: '4px 0 0 0' }}>Haz clic arriba en "Registrar Compra / Gasto" para agregar el primero.</p>
                        </>
                      ) : (
                        <p style={{ margin: 0 }}>No se encontraron gastos que coincidan con la búsqueda o filtro aplicado.</p>
                      )}
                    </div>
                  ) : (
                    <>
                      {/* 1. DESKTOP VIEW: Clean Modern Glass Table */}
                      <div className="table-desktop-view">
                        <table className="modern-glass-table">
                          <thead>
                            <tr>
                              <th 
                                style={{ cursor: 'pointer', userSelect: 'none' }}
                                onClick={() => setExpenseDateOrder(prev => prev === 'desc' ? 'asc' : 'desc')}
                                title="Haz clic para alternar orden por fecha"
                              >
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                                  <span>Fecha</span>
                                  <span style={{ fontSize: '0.72rem', color: 'var(--primary-cyan)' }}>
                                    {expenseDateOrder === 'desc' ? '▼' : '▲'}
                                  </span>
                                </span>
                              </th>
                              <th>Concepto / Compra</th>
                              <th>Chequera / Caja</th>
                              <th>Renglón Asignado</th>
                              <th>Personal / Proveedor</th>
                              <th style={{ textAlign: 'right' }}>Monto</th>
                              <th style={{ textAlign: 'center' }}>Adjunto</th>
                              <th style={{ textAlign: 'right' }}>Acciones</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredExpenses.map((exp) => {
                              const displayDesc = cleanPurchaseDescription(exp.description, project.name);
                              const expChequera = extractChequera(exp) || 'Sin Asignar';
                              const matchedItem = project.budgetItems.find(item => transactionBelongsToBudgetItem(exp, item));
                              const matchedIdx = matchedItem ? project.budgetItems.indexOf(matchedItem) : 0;

                              return (
                                <tr key={exp.id}>
                                  <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                                    {exp.date}
                                  </td>
                                  <td>
                                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', wordBreak: 'break-word', maxWidth: '280px' }}>
                                      {displayDesc}
                                    </div>
                                  </td>
                                  <td>
                                    <span className="badge" style={{
                                      fontSize: '0.74rem',
                                      background: 'rgba(59, 130, 246, 0.1)',
                                      color: '#60a5fa',
                                      border: '1px solid rgba(59, 130, 246, 0.25)',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      whiteSpace: 'nowrap'
                                    }}>
                                      🏦 {expChequera}
                                    </span>
                                  </td>
                                  <td>
                                    {matchedItem ? (
                                      <span className="badge" style={{ 
                                        fontSize: '0.72rem',
                                        background: matchedItem.category === 'materials' ? 'rgba(6,182,212,0.1)' : matchedItem.category === 'labor' ? 'rgba(16,185,129,0.1)' : 'rgba(168,85,247,0.1)',
                                        color: matchedItem.category === 'materials' ? 'var(--primary-cyan)' : matchedItem.category === 'labor' ? '#34d399' : '#c084fc',
                                        borderColor: 'transparent'
                                      }}>
                                        {matchedItem.name}
                                      </span>
                                    ) : (
                                      <span className="badge" style={{ fontSize: '0.7rem', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', borderColor: 'rgba(245, 158, 11, 0.3)' }}>
                                        ⚠️ Sin Renglón
                                      </span>
                                    )}
                                  </td>
                                  <td>
                                    {exp.personnelName ? (
                                      <span style={{ fontSize: '0.82rem', color: 'var(--primary-teal)', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                        👤 {exp.personnelName}
                                      </span>
                                    ) : (
                                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>—</span>
                                    )}
                                  </td>
                                  <td style={{ textAlign: 'right', fontWeight: 700, color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>
                                    {formatCurrency(exp.amount)}
                                  </td>
                                  <td style={{ textAlign: 'center' }}>
                                    <button 
                                      type="button" 
                                      className="budget-action-btn"
                                      style={{ color: exp.receiptBase64 ? 'var(--primary-cyan)' : 'var(--text-muted)' }}
                                      onClick={() => setViewingExpense({ expense: exp, budgetItemIdx: matchedIdx })}
                                      title={exp.receiptBase64 ? "Ver detalle y comprobante adjunto" : "Ver detalle del gasto"}
                                    >
                                      <Eye size={14} />
                                    </button>
                                  </td>
                                  <td style={{ textAlign: 'right' }}>
                                    <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                                      <button 
                                        type="button" 
                                        className="budget-action-btn"
                                        style={{ color: 'var(--primary-orange)' }}
                                        onClick={() => setShowExpenseReceipt(exp)}
                                        title="Imprimir comprobante de egreso"
                                      >
                                        <Printer size={13} />
                                      </button>
                                      <button 
                                        type="button" 
                                        className="budget-action-btn"
                                        style={{ color: 'var(--primary-cyan)' }}
                                        onClick={() => setViewingExpense({ expense: exp, budgetItemIdx: matchedIdx })}
                                        title="Ver detalle del gasto"
                                      >
                                        <Eye size={13} />
                                      </button>
                                      {userRole !== 'viewer' && (
                                        <>
                                          <button 
                                            type="button" 
                                            className="budget-action-btn"
                                            style={{ color: 'var(--primary-cyan)' }}
                                            onClick={() => handleOpenEditExpense(exp, matchedIdx)}
                                            title="Editar gasto"
                                          >
                                            <Edit3 size={13} />
                                          </button>
                                          <button 
                                            type="button" 
                                            className="budget-action-btn"
                                            style={{ color: 'var(--primary-red)' }}
                                            onClick={() => handleDeleteExpense(exp, matchedIdx)}
                                            title="Eliminar gasto"
                                          >
                                            <Trash2 size={13} />
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* 2. MOBILE VIEW: Touch-Friendly Responsive Cards */}
                      <div className="table-mobile-cards">
                        {filteredExpenses.map((exp) => {
                          const displayDesc = cleanPurchaseDescription(exp.description, project.name);
                          const matchedItem = project.budgetItems.find(item => transactionBelongsToBudgetItem(exp, item));
                          const matchedIdx = matchedItem ? project.budgetItems.indexOf(matchedItem) : 0;

                          return (
                            <div key={exp.id} className="mobile-expense-card">
                              <div className="mobile-expense-top">
                                <span className="mobile-expense-desc">{displayDesc}</span>
                                {matchedItem ? (
                                  <span className="badge" style={{ 
                                    fontSize: '0.68rem',
                                    background: matchedItem.category === 'materials' ? 'rgba(6,182,212,0.12)' : matchedItem.category === 'labor' ? 'rgba(16,185,129,0.12)' : 'rgba(168,85,247,0.12)',
                                    color: matchedItem.category === 'materials' ? 'var(--primary-cyan)' : matchedItem.category === 'labor' ? '#34d399' : '#c084fc'
                                  }}>
                                    {matchedItem.name}
                                  </span>
                                ) : (
                                  <span className="badge" style={{ fontSize: '0.68rem', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>
                                    ⚠️ Sin Renglón
                                  </span>
                                )}
                              </div>

                              <div className="mobile-expense-meta-grid">
                                <div>📅 Fecha: <strong style={{ color: 'var(--text-primary)' }}>{exp.date}</strong></div>
                                <div>🏦 Caja: <strong style={{ color: '#60a5fa' }}>{extractChequera(exp) || 'Sin Asignar'}</strong></div>
                                {exp.personnelName && (
                                  <div>👤 Responsable: <strong style={{ color: 'var(--primary-teal)' }}>{exp.personnelName}</strong></div>
                                )}
                              </div>

                              <div className="mobile-expense-footer">
                                <span className="mobile-expense-amount">{formatCurrency(exp.amount)}</span>
                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                                  <button 
                                    type="button" 
                                    className="budget-action-btn"
                                    style={{ color: 'var(--primary-orange)' }}
                                    onClick={() => setShowExpenseReceipt(exp)}
                                    title="Imprimir comprobante de egreso"
                                  >
                                    <Printer size={14} />
                                  </button>
                                  <button 
                                    type="button" 
                                    className="budget-action-btn"
                                    style={{ color: exp.receiptBase64 ? 'var(--primary-cyan)' : 'var(--text-secondary)' }}
                                    onClick={() => setViewingExpense({ expense: exp, budgetItemIdx: matchedIdx })}
                                    title="Ver detalle de la compra y comprobante"
                                  >
                                    <Eye size={14} />
                                  </button>
                                  {userRole !== 'viewer' && (
                                    <>
                                      <button 
                                        type="button" 
                                        className="budget-action-btn"
                                        style={{ color: 'var(--primary-cyan)' }}
                                        onClick={() => handleOpenEditExpense(exp, matchedIdx)}
                                        title="Editar gasto"
                                      >
                                        <Edit3 size={14} />
                                      </button>
                                      <button 
                                        type="button" 
                                        className="budget-action-btn"
                                        style={{ color: 'var(--primary-red)' }}
                                        onClick={() => handleDeleteExpense(exp, matchedIdx)}
                                        title="Eliminar gasto"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            );
          })()}

            {/* Total Budget Summary card */}
            <div className="budget-summary-grid">
              <div className="budget-summary-card">
                <span className="budget-summary-label">Estimado Presupuestado Total</span>
                <div className="budget-summary-value" style={{ color: 'var(--text-primary)' }}>
                  {formatCurrency(totalBudgetEst)}
                </div>
              </div>
              <div className="budget-summary-card">
                <span className="budget-summary-label">Total Ejecutado en Obra</span>
                <div className="budget-summary-value" style={{ color: totalBudgetAct > totalBudgetEst ? 'var(--primary-red)' : 'var(--primary-cyan)' }}>
                  {formatCurrency(totalBudgetAct)}
                </div>
              </div>
              <div className="budget-summary-card" style={{ 
                borderColor: (totalBudgetEst - totalBudgetAct) >= 0 ? 'rgba(16, 185, 129, 0.3)' : 'rgba(244, 63, 94, 0.3)',
                background: (totalBudgetEst - totalBudgetAct) >= 0 ? 'rgba(16, 185, 129, 0.03)' : 'rgba(244, 63, 94, 0.03)'
              }}>
                <span className="budget-summary-label">
                  {(totalBudgetEst - totalBudgetAct) >= 0 ? 'Saldo Disponible Global' : 'Sobrecosto / Déficit'}
                </span>
                <div className="budget-summary-value" style={{ color: (totalBudgetEst - totalBudgetAct) >= 0 ? '#10b981' : '#f43f5e' }}>
                  {formatCurrency(totalBudgetEst - totalBudgetAct)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. DOCUMENTS TAB */}
      {activeTab === 'docs' && (
        <div className="glass-panel animate-fade-in" style={{ padding: '22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <div>
              <h3>Expediente de Documentación y Planos</h3>
              <p style={{ fontSize: '0.85rem' }}>Archivo digitalizado de planos arquitectónicos, técnicos, licencias y contratos.</p>
            </div>
            {userRole !== 'viewer' && userRole !== 'client' && (
              <button className="btn btn-primary" onClick={() => setShowScanner(true)}>
                <Plus size={16} /> Escanear o Subir Archivo
              </button>
            )}
          </div>

          {documents.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)', border: '2px dashed var(--border-glass)', borderRadius: '12px' }}>
              <FileText size={48} style={{ color: 'var(--text-muted)', marginBottom: '15px' }} />
              <p style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '5px' }}>Expediente Vacío</p>
              <p style={{ fontSize: '0.85rem' }}>Sube o escanea el contrato firmado del cliente o sus recibos para tenerlos aquí respaldados.</p>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '15px' }}>
              {documents.map((doc) => (
                <div key={doc.id} className="glass-panel" style={{ padding: '15px', display: 'flex', flexDirection: 'column', height: '100%', background: 'rgba(255,255,255,0.02)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '10px' }}>
                    {(() => {
                      const badge = getDocTypeBadge(doc.type);
                      return (
                        <span className="badge" style={{ fontSize: '0.65rem', background: badge.bg, color: badge.color }}>
                          {badge.label}
                        </span>
                      );
                    })()}
                  </div>

                  <h4 style={{ fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '8px', wordBreak: 'break-word', flex: 1 }}>
                    {doc.name}
                  </h4>

                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '15px' }}>
                    Subido: {doc.uploadDate}
                  </div>

                  <div style={{ display: 'flex', gap: '6px' }}>
                    <a 
                      href={doc.fileBase64} 
                      download={doc.name}
                      className="btn btn-secondary" 
                      style={{ padding: '6px', fontSize: '0.8rem', flex: 1, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      title="Descargar"
                    >
                      <Download size={14} />
                    </a>
                    <button 
                      type="button"
                      className="btn btn-primary" 
                      style={{ padding: '6px', fontSize: '0.8rem', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      onClick={() => {
                        setActiveViewDocument(doc);
                        setIsEditingDoc(false);
                      }}
                      title="Ver Documento"
                    >
                      <Eye size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 5. BITACORA / PROGRESS GALLERY TAB */}
      {activeTab === 'gallery' && (
        <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Fases / Cronograma Estimado */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h3 style={{ margin: 0, color: 'var(--primary-cyan)' }}>Cronograma de Fases (Plan vs Real)</h3>
              {userRole !== 'viewer' && userRole !== 'client' && !isDesign && (
                <button 
                  className="btn btn-secondary" 
                  onClick={() => {
                    let initialPhases = JSON.parse(JSON.stringify(project.phases || []));
                    if (initialPhases.length === 0) {
                      initialPhases = generateDefaultPhases(project.startDate, project.endDate);
                    }
                    setTempPhases(initialPhases);
                    setShowPhaseManager(true);
                  }}
                >
                  <Edit3 size={16} /> Editar Cronograma
                </button>
              )}
            </div>
            
            {(!project.phases || project.phases.length === 0) ? (
              <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No hay fases planificadas para esta obra.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                {project.phases.map((phase) => (
                  <div key={phase.id} style={{ background: 'rgba(255,255,255,0.02)', padding: '15px', borderRadius: '8px', border: '1px solid var(--border-glass)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <div 
                          style={{ display: 'flex', alignItems: 'center', cursor: (userRole !== 'viewer' && userRole !== 'client') ? 'pointer' : 'default' }}
                          onClick={async () => {
                            if (userRole === 'viewer' || userRole === 'client') return;
                            const newProgress = phase.progress === 100 ? 0 : 100;
                            const updatedPhases = project.phases.map(p => p.id === phase.id ? { ...p, progress: newProgress } : p);
                            const { progress: autoProgress, status: autoStatus } = calculateProjectProgressAndStatus(project, updatedPhases);
                            await onUpdate({
                              ...project,
                              phases: updatedPhases,
                              progress: autoProgress,
                              status: autoStatus
                            });
                          }}
                          title={phase.progress === 100 ? "Marcar como incompleta" : "Marcar como terminada (100%)"}
                        >
                          {phase.progress === 100 ? (
                            <CheckSquare size={18} style={{ color: 'var(--primary-teal)' }} />
                          ) : (
                            <div style={{ width: '16px', height: '16px', border: '2px solid var(--text-muted)', borderRadius: '3px' }}></div>
                          )}
                        </div>
                        <div style={{ 
                          fontWeight: 600, 
                          textDecoration: phase.progress === 100 ? 'line-through' : 'none',
                          color: phase.progress === 100 ? 'var(--text-muted)' : 'inherit'
                        }}>
                          {phase.name}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          {phase.startDate} a {phase.endDate}
                        </div>
                        {userRole !== 'viewer' && userRole !== 'client' && (
                          <button 
                            className="btn-icon" 
                            style={{ color: 'var(--primary-cyan)', padding: '2px' }} 
                            title="Editar % Avance"
                            onClick={async () => {
                              const input = window.prompt(`Actualizar porcentaje de avance para "${phase.name}" (0-100):`, phase.progress || 0);
                              if (input !== null && input.trim() !== '' && !isNaN(input)) {
                                const val = Math.max(0, Math.min(100, parseInt(input)));
                                const updatedPhases = project.phases.map(p => p.id === phase.id ? { ...p, progress: val } : p);
                                const { progress: autoProgress, status: autoStatus } = calculateProjectProgressAndStatus(project, updatedPhases);
                                await onUpdate({
                                  ...project,
                                  phases: updatedPhases,
                                  progress: autoProgress,
                                  status: autoStatus
                                });
                              }
                            }}
                          >
                            <Edit3 size={14} />
                          </button>
                        )}
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                      <span>Avance Reportado</span>
                      <span style={{ fontWeight: 700, color: 'var(--primary-cyan)' }}>{phase.progress}%</span>
                    </div>
                    <div className="progress-bar-container" style={{ margin: '0' }}>
                      <div className="progress-bar-fill" style={{ width: `${phase.progress}%`, background: 'var(--primary-cyan)' }}></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel" style={{ padding: '22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px' }}>
              <div>
                <h3>Bitácora Fotográfica de Obra</h3>
                <p style={{ fontSize: '0.85rem' }}>Línea de tiempo del avance físico y registro multimedia.</p>
              </div>
            {userRole !== 'viewer' && userRole !== 'client' && !isDesign && (
              <button 
                className="btn btn-primary" 
                onClick={() => {
                  setTimelineData({
                    id: null,
                    description: '',
                    uploadDate: new Date().toISOString().split('T')[0],
                    phaseId: '',
                    media: []
                  });
                  setShowAddTimeline(true);
                }}
              >
                <Plus size={16} /> Agregar Avance de Obra
              </button>
            )}
          </div>

          {progressLogs.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '40px 20px', color: 'var(--text-secondary)', border: '2px dashed var(--border-glass)', borderRadius: '12px' }}>
              <ImageIcon size={48} style={{ color: 'var(--text-muted)', marginBottom: '15px' }} />
              <p style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '5px' }}>Sin Registros de Avance</p>
              <p style={{ fontSize: '0.85rem' }}>Registra hitos del progreso de la construcción adjuntando fotos o videos del terreno.</p>
            </div>
          ) : (
            <div className="timeline">
              {progressLogs.map((item) => (
                <div key={item.id} className="timeline-item">
                  <div className="timeline-dot"></div>
                  <div className="timeline-content" style={{ width: '100%' }}>
                    <div className="timeline-meta" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className="timeline-date" style={{ fontSize: '0.85rem', color: 'var(--primary-cyan)', fontWeight: 600 }}>{item.uploadDate}</span>
                        {item.phaseId && (
                          <span style={{ fontSize: '0.65rem', background: 'rgba(245,158,11,0.15)', color: '#fde047', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(245,158,11,0.3)' }}>
                            {(project.phases || []).find(p => p.id === item.phaseId)?.name || 'Fase'}
                          </span>
                        )}
                      </div>
                      {userRole !== 'viewer' && userRole !== 'client' && !isDesign && (
                        <div style={{ display: 'flex', gap: '10px' }}>
                          <button 
                            type="button"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-secondary)' }} 
                            onClick={() => {
                              setTimelineData({
                                id: item.id,
                                description: item.description,
                                uploadDate: item.uploadDate,
                                phaseId: item.phaseId || '',
                                media: [...item.media]
                              });
                              setShowAddTimeline(true);
                            }}
                            title="Editar avance"
                          >
                            <Edit3 size={14} />
                          </button>
                          <button 
                            type="button"
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary-red)' }} 
                            onClick={() => handleDeleteProgressLog(item.id)}
                            title="Eliminar avance"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      )}
                    </div>
                    <p style={{ color: 'var(--text-primary)', fontSize: '0.95rem', marginBottom: '12px', marginTop: '6px' }}>
                      {item.description}
                    </p>

                    {item.media && item.media.length > 0 && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '12px', marginTop: '10px' }}>
                        {item.media.map((mediaItem, idx) => (
                          <div key={idx} style={{ position: 'relative', height: '110px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-glass)', background: 'rgba(0,0,0,0.2)' }}>
                            {mediaItem.fileType === 'video' ? (
                              <video 
                                src={mediaItem.fileBase64} 
                                style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }} 
                                onClick={() => {
                                  const w = window.open();
                                  w.document.write(`<div style="background:#000; width:100vw; height:100vh; display:flex; align-items:center; justify-content:center;"><video src="${mediaItem.fileBase64}" controls style="max-width:100%; max-height:100vh; display:block;" /></div>`);
                                  w.document.body.style.margin = '0';
                                  w.document.title = "Video de Avance";
                                }} 
                              />
                            ) : (
                              <img 
                                src={mediaItem.fileBase64} 
                                alt="Avance" 
                                loading="lazy"
                                style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }}
                                onClick={() => {
                                  const w = window.open();
                                  w.document.write(`<div style="background:#000; width:100vw; height:100vh; display:flex; align-items:center; justify-content:center;"><img src="${mediaItem.fileBase64}" style="max-width:100%; max-height:100vh; display:block;" /></div>`);
                                  w.document.body.style.margin = '0';
                                  w.document.title = "Imagen de Avance";
                                }}
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
          </div>
        </div>
      )}

      {/* EXPENSE LOGGING MODAL FORM */}
      {showAddExpense && (
        <div className="modal-overlay">
          <div className="modal-content expense-form-modal">
            <div className="modal-header">
              <h3>{editingExpenseId !== null ? 'Editar Gasto / Compra' : 'Registrar Compra / Gasto en Obra'}</h3>
              <button 
                type="button" 
                className="btn-icon" 
                disabled={isSavingExpense}
                onClick={() => { 
                  if (isSavingExpense) return;
                  setShowAddExpense(false); 
                  setEditingExpenseId(null); 
                }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleAddExpenseSubmit} className="expense-form-element">
              <fieldset disabled={isSavingExpense} className="expense-form-fieldset">
                {/* Responsive 2-column layout on tablet/desktop, stacked on mobile */}
                <div className="expense-form-layout">
                  {/* COLUMNA IZQUIERDA: Campos del formulario */}
                  <div className="expense-form-fields-col">
                    {/* Financial balance verification panel */}
                    {(() => {
                      const remainingCash = totalPaid - totalBudgetAct;
                      const newExpenseAmt = parseFloat(expenseData.amount) || 0;
                      const projectedBalance = remainingCash - newExpenseAmt;
                      return (
                        <div style={{ 
                          background: 'rgba(255, 255, 255, 0.02)', 
                          border: '1px solid var(--border-glass)', 
                          borderRadius: '10px', 
                          padding: '12px 15px', 
                          marginBottom: '6px', 
                          fontSize: '0.85rem'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Ingresos Cobrados (Cliente):</span>
                            <span style={{ fontWeight: 700, color: 'var(--primary-teal)' }}>{formatCurrency(totalPaid)}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                            <span style={{ color: 'var(--text-secondary)' }}>Egresos Acumulados:</span>
                            <span style={{ fontWeight: 700, color: 'var(--primary-red)' }}>{formatCurrency(totalBudgetAct)}</span>
                          </div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-glass)', paddingTop: '6px', fontWeight: 600 }}>
                            <span style={{ color: 'var(--text-primary)' }}>Caja Disponible de la Obra:</span>
                            <span style={{ color: remainingCash >= 0 ? 'var(--primary-teal)' : 'var(--primary-red)' }}>{formatCurrency(remainingCash)}</span>
                          </div>

                          {newExpenseAmt > 0 && (
                            <div style={{ 
                              marginTop: '10px', 
                              paddingTop: '8px', 
                              borderTop: '1px dashed var(--border-glass)', 
                              display: 'flex', 
                              justifyContent: 'space-between', 
                              fontWeight: 700 
                            }}>
                              <span style={{ color: 'var(--text-secondary)' }}>Saldo Proyectado:</span>
                              <span style={{ color: projectedBalance >= 0 ? 'var(--primary-cyan)' : 'var(--primary-red)' }}>
                                {formatCurrency(projectedBalance)}
                              </span>
                            </div>
                          )}

                          {projectedBalance < 0 && (
                            <div style={{ 
                              marginTop: '10px', 
                              background: 'rgba(244, 63, 94, 0.08)', 
                              border: '1px solid rgba(244, 63, 94, 0.25)', 
                              borderRadius: '8px', 
                              padding: '8px 10px', 
                              color: '#fca5a5', 
                              display: 'flex', 
                              gap: '6px', 
                              alignItems: 'center', 
                              fontSize: '0.8rem',
                              fontWeight: 500
                            }}>
                              <span style={{ fontSize: '1.1rem' }}>⚠️</span>
                              <span>
                                ¡Advertencia! Este gasto supera el dinero cobrado al cliente. Quedarás con saldo negativo por <strong>{formatCurrency(Math.abs(projectedBalance))}</strong>.
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="form-group">
                      <label>Renglón Presupuestario Asociado</label>
                      <select
                        className="form-control"
                        value={expenseData.categoryIndex}
                        onChange={(e) => {
                          const idx = parseInt(e.target.value);
                          const associatedPersonId = project.budgetItems[idx]?.personnelId || '';
                          setExpenseData(prev => ({ 
                            ...prev, 
                            categoryIndex: idx,
                            personnelId: associatedPersonId
                          }));
                        }}
                      >
                        {project.budgetItems.map((item, idx) => (
                          <option key={idx} value={idx}>
                            {item.name} ({item.category === 'materials' ? 'Materiales' : item.category === 'labor' ? 'Mano de Obra' : 'Licencia'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Asociar a Personal / Empleado (Opcional)</label>
                      <select
                        className="form-control"
                        value={expenseData.personnelId || ''}
                        onChange={(e) => setExpenseData(prev => ({ ...prev, personnelId: e.target.value }))}
                      >
                        <option value="">-- No asociar (Gasto general) --</option>
                        {personnel.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.name} - {p.jobTitle || 'Sin Cargo'} (Cédula: {p.documentId})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* SELECTOR DE CHEQUERA / CAJA */}
                    <div className="form-group" style={{ background: 'rgba(59, 130, 246, 0.05)', padding: '12px', borderRadius: '10px', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <label style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700, color: '#60a5fa', fontSize: '0.9rem' }}>
                          <Landmark size={16} />
                          Chequera / Caja de Pago
                        </label>
                        <button
                          type="button"
                          onClick={() => setShowNewChequeraInput(!showNewChequeraInput)}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--primary-cyan)',
                            fontSize: '0.78rem',
                            cursor: 'pointer',
                            padding: '0 4px',
                            fontWeight: 600,
                            textDecoration: 'underline'
                          }}
                        >
                          {showNewChequeraInput ? '✕ Cancelar' : '+ Agregar otra caja'}
                        </button>
                      </div>

                      {showNewChequeraInput ? (
                        <div style={{ display: 'flex', gap: '8px', marginTop: '4px' }}>
                          <input
                            type="text"
                            className="form-control"
                            placeholder="Ej. Caja Dumar, Bancolombia, etc."
                            value={newChequeraName}
                            onChange={(e) => setNewChequeraName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                if (newChequeraName.trim()) {
                                  const updated = saveNewChequera(newChequeraName.trim());
                                  setChequerasList(updated);
                                  setExpenseData(prev => ({ ...prev, chequera: newChequeraName.trim() }));
                                  setNewChequeraName('');
                                  setShowNewChequeraInput(false);
                                }
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ padding: '6px 14px', fontSize: '0.85rem', whiteSpace: 'nowrap' }}
                            onClick={() => {
                              if (newChequeraName.trim()) {
                                const updated = saveNewChequera(newChequeraName.trim());
                                setChequerasList(updated);
                                setExpenseData(prev => ({ ...prev, chequera: newChequeraName.trim() }));
                                setNewChequeraName('');
                                setShowNewChequeraInput(false);
                              }
                            }}
                          >
                            Guardar
                          </button>
                        </div>
                      ) : (
                        <select
                          className="form-control"
                          value={expenseData.chequera || ''}
                          onChange={(e) => {
                            if (e.target.value === '__add_new__') {
                              setShowNewChequeraInput(true);
                            } else {
                              setExpenseData(prev => ({ ...prev, chequera: e.target.value }));
                            }
                          }}
                          style={{ fontWeight: 600 }}
                        >
                          <option value="">-- Sin Chequera (En blanco) --</option>
                          {chequerasList.map((ch, idx) => (
                            <option key={idx} value={ch}>🏦 {ch}</option>
                          ))}
                          <option value="__add_new__">➕ Agregar nueva chequera / caja...</option>
                        </select>
                      )}
                      <p style={{ fontSize: '0.72rem', color: 'var(--text-muted)', margin: '6px 0 0 0' }}>
                        💡 Selecciona de qué cuenta o caja de efectivo sale el dinero para esta compra.
                      </p>
                    </div>

                    <div className="form-group">
                      <label>Detalle / Descripción de Compra</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Ej. Compra de cemento Portland x 50 sacos"
                        value={expenseData.description}
                        onChange={(e) => setExpenseData(prev => ({ ...prev, description: e.target.value }))}
                        required
                      />
                    </div>

                    <div className="form-row">
                      <div className="form-group">
                        <label>Valor Factura ($)</label>
                        <input
                          type="number"
                          className="form-control"
                          placeholder="Ej. 1850000"
                          value={expenseData.amount}
                          onChange={handleExpenseAmountChange}
                          required
                        />
                      </div>
                      <div className="form-group">
                        <label>Fecha Factura</label>
                        <input
                          type="date"
                          className="form-control"
                          value={expenseData.date}
                          onChange={(e) => setExpenseData(prev => ({ ...prev, date: e.target.value }))}
                        />
                      </div>

                      {/* Reactive Expense Percentage Calculator Widget */}
                      <div className="form-group" style={{ gridColumn: 'span 2', background: 'rgba(255,255,255,0.02)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-glass)', marginTop: '5px' }}>
                        <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                          Calculadora de Gasto por % de la Obra
                        </label>
                        <div className="budget-calc-container">
                          <div className="budget-calc-input-wrap">
                            <input
                              type="number"
                              className="form-control"
                              style={{ padding: '6px 10px', fontSize: '0.85rem' }}
                              placeholder="Porcentaje (ej: 1.5)"
                              min="0"
                              max="100"
                              step="0.01"
                              value={expensePercentage}
                              onChange={handleExpensePercentageChange}
                            />
                            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>%</span>
                          </div>
                          <div className="budget-calc-info">
                            De un total contratado de: <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(project.totalCost)}</strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* COLUMNA DERECHA: Adjuntar Soporte con Preview Visual */}
                  <div className="expense-form-upload-col">
                    <div className="expense-upload-box">
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                        <label style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <ImageIcon size={16} style={{ color: 'var(--primary-cyan)' }} /> Comprobante / Factura Adjunta
                        </label>
                        {expenseData.receiptBase64 ? (
                          <span style={{ fontSize: '0.75rem', color: '#10b981', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600, background: 'rgba(16, 185, 129, 0.1)', padding: '2px 8px', borderRadius: '12px', border: '1px solid rgba(16, 185, 129, 0.25)' }}>
                            <CheckCircle size={12} /> Soporte adjunto
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Opcional</span>
                        )}
                      </div>

                      {/* Input para Archivo / Galería (sin capture para permitir seleccionar de disco o fotos) */}
                      <input
                        type="file"
                        id="project-expense-receipt-upload"
                        style={{ display: 'none' }}
                        accept="image/*,application/pdf"
                        onChange={async (e) => {
                          const file = e.target.files[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = async () => {
                              let base64 = reader.result;
                              if (file.type.startsWith('image/')) {
                                base64 = await compressImage(base64, 1200, 1200, 0.7);
                              }
                              setExpenseData(prev => ({ ...prev, receiptBase64: base64 }));
                            };
                            reader.readAsDataURL(file);
                          }
                          e.target.value = '';
                        }}
                      />

                      {/* Input secundario para Cámara directa */}
                      <input
                        type="file"
                        id="project-expense-camera-upload"
                        style={{ display: 'none' }}
                        accept="image/*"
                        capture="environment"
                        onChange={async (e) => {
                          const file = e.target.files[0];
                          if (file) {
                            const reader = new FileReader();
                            reader.onloadend = async () => {
                              let base64 = reader.result;
                              base64 = await compressImage(base64, 1200, 1200, 0.7);
                              setExpenseData(prev => ({ ...prev, receiptBase64: base64 }));
                            };
                            reader.readAsDataURL(file);
                          }
                          e.target.value = '';
                        }}
                      />

                      {/* Preview or Upload Zone */}
                      {expenseData.receiptBase64 ? (
                        <div className="expense-preview-wrapper">
                          {expenseData.receiptBase64.startsWith('data:application/pdf') || expenseData.receiptBase64.endsWith('.pdf') ? (
                            <div className="expense-detail-pdf-preview" style={{ height: '240px', marginTop: '4px' }}>
                              <embed src={expenseData.receiptBase64} type="application/pdf" width="100%" height="100%" />
                            </div>
                          ) : (
                            <div 
                              className="expense-preview-container"
                              title="Haz clic para ver comprobante en tamaño completo"
                              onClick={() => {
                                const w = window.open('');
                                if (w) {
                                  w.document.write(`<div style="background:#0b1120; width:100vw; height:100vh; display:flex; align-items:center; justify-content:center; margin:0;"><img src="${expenseData.receiptBase64}" style="max-width:98%; max-height:98vh; object-fit:contain; border-radius:8px; box-shadow:0 10px 30px rgba(0,0,0,0.6);" /></div>`);
                                }
                              }}
                            >
                              <img 
                                src={expenseData.receiptBase64} 
                                alt="Vista previa del comprobante cargado" 
                              />
                              <div style={{ position: 'absolute', bottom: '8px', right: '8px', background: 'rgba(0,0,0,0.65)', padding: '4px 8px', borderRadius: '6px', fontSize: '0.72rem', color: '#fff', pointerEvents: 'none', backdropFilter: 'blur(4px)' }}>
                                🔍 Clic para ampliar
                              </div>
                            </div>
                          )}

                          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' }}>
                            <label 
                              htmlFor="project-expense-receipt-upload" 
                              className="btn btn-secondary" 
                              style={{ 
                                cursor: 'pointer', 
                                padding: '8px 14px', 
                                fontSize: '0.8rem', 
                                display: 'inline-flex', 
                                alignItems: 'center', 
                                gap: '6px',
                                margin: 0
                              }}
                            >
                              <Upload size={14} /> Cambiar archivo
                            </label>
                            <label 
                              htmlFor="project-expense-camera-upload" 
                              className="btn btn-secondary" 
                              style={{ 
                                cursor: 'pointer', 
                                padding: '8px 14px', 
                                fontSize: '0.8rem', 
                                display: 'inline-flex', 
                                alignItems: 'center', 
                                gap: '6px',
                                margin: 0
                              }}
                            >
                              <Camera size={14} /> Tomar foto
                            </label>
                            <button 
                              type="button" 
                              className="btn btn-danger" 
                              style={{ 
                                padding: '8px 14px', 
                                fontSize: '0.8rem', 
                                display: 'inline-flex', 
                                alignItems: 'center', 
                                gap: '6px' 
                              }}
                              onClick={(e) => {
                                e.preventDefault();
                                setExpenseData(prev => ({ ...prev, receiptBase64: '' }));
                              }}
                            >
                              <Trash2 size={14} /> Quitar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="expense-empty-upload-zone">
                          <label 
                            htmlFor="project-expense-receipt-upload" 
                            style={{ 
                              cursor: 'pointer', 
                              display: 'flex', 
                              flexDirection: 'column', 
                              alignItems: 'center', 
                              justifyContent: 'center', 
                              padding: '28px 16px', 
                              border: '1px dashed var(--border-glass)', 
                              borderRadius: '10px', 
                              background: 'rgba(255,255,255,0.01)', 
                              textAlign: 'center',
                              margin: 0,
                              transition: 'var(--transition-smooth)'
                            }}
                          >
                            <Upload size={34} style={{ color: 'var(--primary-cyan)', marginBottom: '10px', opacity: 0.9 }} />
                            <p style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--primary-cyan)', margin: '0 0 4px 0' }}>
                              Elegir imagen o PDF desde el dispositivo
                            </p>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', margin: 0 }}>
                              Formatos JPG, PNG, WEBP o PDF
                            </p>
                          </label>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{ flex: 1, height: '1px', background: 'var(--border-glass)' }} />
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>O también</span>
                            <div style={{ flex: 1, height: '1px', background: 'var(--border-glass)' }} />
                          </div>

                          <label 
                            htmlFor="project-expense-camera-upload" 
                            className="btn btn-secondary"
                            style={{ 
                              cursor: 'pointer', 
                              display: 'flex', 
                              alignItems: 'center', 
                              justifyContent: 'center', 
                              gap: '8px',
                              padding: '10px 16px',
                              fontSize: '0.85rem',
                              margin: 0
                            }}
                          >
                            <Camera size={16} /> Tomar foto con la cámara
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="modal-footer">
                  <button 
                    type="button" 
                    className="btn btn-secondary" 
                    disabled={isSavingExpense}
                    onClick={() => { 
                      if (isSavingExpense) return;
                      setShowAddExpense(false); 
                      setEditingExpenseId(null); 
                    }}
                  >
                    Cancelar
                  </button>
                  <button 
                    type="submit" 
                    className="btn btn-primary"
                    disabled={isSavingExpense}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
                  >
                    {isSavingExpense ? (
                      <>
                        <Loader2 size={16} className="spin-animation" />
                        <span>{editingExpenseId !== null ? 'Guardando cambios...' : 'Guardando compra...'}</span>
                      </>
                    ) : (
                      <span>{editingExpenseId !== null ? 'Guardar Cambios' : 'Registrar Transacción'}</span>
                    )}
                  </button>
                </div>
              </fieldset>
            </form>
          </div>
        </div>
      )}

      {/* EXPENSE DETAIL MODAL (VIEW ON EYE CLICK) */}
      {viewingExpense && (() => {
        const exp = viewingExpense.expense;
        const displayDesc = cleanPurchaseDescription(exp.description, project.name) || 'Sin descripción';
        
        // Beneficiary details
        let benName = exp.personnelName || null;
        let benDoc = null;
        if (!benName && exp.description) {
          const match = exp.description.match(/\[Pagado a: (.*?) - Cédula: (.*?)\]/);
          if (match && match[1]) {
            benName = match[1].trim();
            benDoc = match[2]?.trim();
          }
        }
        if (!benDoc && exp.personnelId && personnel) {
          const p = personnel.find(per => per.id === exp.personnelId);
          if (p) {
            benDoc = p.documentId;
            if (!benName) benName = p.name;
          }
        }

        // Matched budget item
        const matchedItem = project.budgetItems?.find(item => transactionBelongsToBudgetItem(exp, item));

        return (
          <div className="modal-overlay" onClick={() => setViewingExpense(null)}>
            <div 
              className="modal-content expense-detail-modal"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Receipt size={20} style={{ color: 'var(--primary-cyan)' }} />
                  <h3 style={{ margin: 0, fontSize: '1.15rem' }}>Detalle de Compra / Gasto</h3>
                </div>
                <button 
                  type="button" 
                  className="btn-icon" 
                  onClick={() => setViewingExpense(null)}
                  title="Cerrar"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Responsive Body: on mobile 1-column stacked, on tablet/desktop 2-columns (left: info, right: image) */}
              <div className="expense-detail-layout">
                {/* COLUMNA IZQUIERDA: Información, Monto, Descripción y Metadatos */}
                <div className="expense-detail-info-col">
                  {/* Highlighted Amount & Category banner */}
                  <div style={{
                    background: 'linear-gradient(135deg, rgba(255, 109, 0, 0.08) 0%, rgba(16, 185, 129, 0.05) 100%)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: '12px',
                    padding: '16px 20px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '10px'
                  }}>
                    <div>
                      <span style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700, letterSpacing: '0.5px' }}>
                        Valor Registrado
                      </span>
                      <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'var(--primary-teal)', lineHeight: '1.2' }}>
                        {formatCurrency(exp.amount)}
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700, display: 'block', marginBottom: '4px' }}>
                        Renglón Presupuestal
                      </span>
                      {matchedItem ? (
                        <span className="badge" style={{
                          fontSize: '0.8rem',
                          padding: '5px 10px',
                          background: matchedItem.category === 'materials' ? 'rgba(6,182,212,0.15)' : matchedItem.category === 'labor' ? 'rgba(16,185,129,0.15)' : 'rgba(168,85,247,0.15)',
                          color: matchedItem.category === 'materials' ? 'var(--primary-cyan)' : matchedItem.category === 'labor' ? '#34d399' : '#c084fc',
                          borderColor: 'transparent',
                          fontWeight: 600
                        }}>
                          {matchedItem.name} ({matchedItem.category === 'materials' ? 'Materiales' : matchedItem.category === 'labor' ? 'Mano de Obra' : 'Licencias'})
                        </span>
                      ) : (
                        <span className="badge" style={{ fontSize: '0.8rem', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>
                          ⚠️ Sin Renglón Asignado
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Description Box */}
                  <div style={{
                    background: 'rgba(255, 255, 255, 0.02)',
                    border: '1px solid var(--border-glass)',
                    borderRadius: '10px',
                    padding: '14px 16px'
                  }}>
                    <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700, marginBottom: '6px' }}>
                      Concepto / Detalle de la Compra
                    </div>
                    <div style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: '1.4' }}>
                      {displayDesc}
                    </div>
                  </div>

                  {/* Metadata Grid */}
                  <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                    gap: '12px'
                  }}>
                    <div style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: '8px',
                      padding: '10px 14px'
                    }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        📅 Fecha de Factura / Gasto
                      </span>
                      <strong style={{ color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                        {exp.date || 'Sin fecha'}
                      </strong>
                    </div>

                    <div style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: '8px',
                      padding: '10px 14px'
                    }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        👤 Personal / Beneficiario
                      </span>
                      <strong style={{ color: benName ? 'var(--primary-teal)' : 'var(--text-muted)', fontSize: '0.9rem' }}>
                        {benName ? `${benName}${benDoc ? ` (CC: ${benDoc})` : ''}` : 'Gasto General de Obra'}
                      </strong>
                    </div>

                    <div style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: '8px',
                      padding: '10px 14px'
                    }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        🏗️ Obra Asociada
                      </span>
                      <strong style={{ color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                        {project.name}
                      </strong>
                    </div>

                    <div style={{
                      background: 'rgba(255, 255, 255, 0.02)',
                      border: '1px solid var(--border-glass)',
                      borderRadius: '8px',
                      padding: '10px 14px'
                    }}>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginBottom: '2px' }}>
                        🧾 ID de Registro
                      </span>
                      <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {exp.id}
                      </span>
                    </div>

                    <div style={{
                      background: 'rgba(59, 130, 246, 0.05)',
                      border: '1px solid rgba(59, 130, 246, 0.25)',
                      borderRadius: '8px',
                      padding: '10px 14px'
                    }}>
                      <span style={{ fontSize: '0.75rem', color: '#60a5fa', display: 'block', marginBottom: '2px', fontWeight: 600 }}>
                        🏦 Chequera / Caja Pagadora
                      </span>
                      <strong style={{ color: '#93c5fd', fontSize: '0.95rem' }}>
                        {extractChequera(exp) || 'Sin Asignar (En blanco)'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* COLUMNA DERECHA: Imagen / Documento / Soporte Adjunto */}
                <div className="expense-detail-media-col">
                  <div className="expense-detail-media-box">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                      <span style={{ fontSize: '0.78rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700 }}>
                        Comprobante / Soporte Adjunto
                      </span>
                      {exp.receiptBase64 && (
                        <button
                          type="button"
                          style={{ fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--primary-cyan)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                          onClick={() => {
                            const w = window.open();
                            if (exp.receiptBase64.startsWith('data:application/pdf')) {
                              w.document.write(`<embed width="100%" height="100%" src="${exp.receiptBase64}" type="application/pdf" />`);
                            } else {
                              w.document.write(`<div style="background:#000; width:100vw; height:100vh; display:flex; align-items:center; justify-content:center;"><img src="${exp.receiptBase64}" style="max-width:100%; max-height:100vh;" /></div>`);
                            }
                            w.document.body.style.margin = '0';
                          }}
                          title="Abrir en pestaña nueva"
                        >
                          <ExternalLink size={14} /> Abrir completo
                        </button>
                      )}
                    </div>

                    {exp.receiptBase64 ? (
                      exp.receiptBase64.startsWith('data:application/pdf') || exp.receiptBase64.endsWith('.pdf') ? (
                        <div className="expense-detail-pdf-preview">
                          <embed src={exp.receiptBase64} type="application/pdf" width="100%" height="100%" />
                        </div>
                      ) : (
                        <div className="expense-detail-img-preview">
                          <img 
                            src={exp.receiptBase64} 
                            alt="Comprobante de compra" 
                          />
                        </div>
                      )
                    ) : (
                      <div className="expense-detail-empty-media">
                        <ImageIcon size={36} style={{ opacity: 0.35, marginBottom: '8px' }} />
                        <span>Esta compra o gasto no cuenta con soporte fotográfico adjunto.</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* FOOTER: ELIMINAR (LEFT) & EDITAR (RIGHT) */}
              <div 
                className="modal-footer" 
                style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center',
                  padding: '14px 20px',
                  borderTop: '1px solid var(--border-glass)' 
                }}
              >
                {userRole !== 'viewer' ? (
                  <button 
                    type="button" 
                    className="btn btn-danger"
                    style={{ 
                      display: 'inline-flex', 
                      alignItems: 'center', 
                      gap: '8px', 
                      padding: '8px 18px', 
                      fontSize: '0.88rem',
                      fontWeight: 600
                    }}
                    onClick={async () => {
                      const success = await handleDeleteExpense(viewingExpense.expense, viewingExpense.budgetItemIdx);
                      if (success) {
                        setViewingExpense(null);
                      }
                    }}
                  >
                    <Trash2 size={16} /> Eliminar
                  </button>
                ) : <div />}

                {userRole !== 'viewer' ? (
                  <button 
                    type="button" 
                    className="btn btn-primary"
                    style={{ 
                      display: 'inline-flex', 
                      alignItems: 'center', 
                      gap: '8px', 
                      padding: '8px 20px', 
                      fontSize: '0.88rem',
                      fontWeight: 600
                    }}
                    onClick={() => {
                      const targetExp = viewingExpense.expense;
                      const targetIdx = viewingExpense.budgetItemIdx;
                      setViewingExpense(null);
                      handleOpenEditExpense(targetExp, targetIdx);
                    }}
                  >
                    <Edit3 size={16} /> Editar
                  </button>
                ) : (
                  <button 
                    type="button" 
                    className="btn btn-secondary" 
                    onClick={() => setViewingExpense(null)}
                  >
                    Cerrar
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* TIMELINE ADD/EDIT MODAL */}
      {showAddTimeline && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>{timelineData.id ? 'Editar Avance de Obra' : 'Registrar Avance de Obra'}</h3>
              <button className="btn-icon" onClick={() => setShowAddTimeline(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleAddTimelineSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
                <div className="form-group">
                  <label>Fecha del Avance</label>
                  <input
                    type="date"
                    className="form-control"
                    value={timelineData.uploadDate}
                    onChange={(e) => setTimelineData(prev => ({ ...prev, uploadDate: e.target.value }))}
                    required
                  />
                </div>

                <div className="form-group">
                  <label>Fase a la que pertenece (Opcional)</label>
                  <select
                    className="form-control"
                    value={timelineData.phaseId || ''}
                    onChange={(e) => setTimelineData(prev => ({ ...prev, phaseId: e.target.value }))}
                  >
                    <option value="">-- Sin Fase Específica --</option>
                    {(project.phases || []).map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Descripción del Avance</label>
                  <textarea
                    rows="3"
                    className="form-control"
                    placeholder="Ej. Finalización del encofrado del primer piso y colocación de tuberías..."
                    value={timelineData.description}
                    onChange={(e) => setTimelineData(prev => ({ ...prev, description: e.target.value }))}
                    required
                  ></textarea>
                </div>

                <div className="form-group">
                  <label>Fotos / Videos del Avance (Puedes elegir múltiples)</label>
                  <input
                    type="file"
                    className="form-control"
                    accept="image/*,video/*"
                    multiple
                    onChange={handleTimelineFilesChange}
                  />
                </div>

                {/* Previews of uploaded media in the log */}
                {timelineData.media && timelineData.media.length > 0 && (
                  <div>
                    <label style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      Archivos Seleccionados ({timelineData.media.length})
                    </label>
                    <div style={{ 
                      display: 'grid', 
                      gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))', 
                      gap: '10px', 
                      marginTop: '8px',
                      maxHeight: '180px',
                      overflowY: 'auto',
                      padding: '5px',
                      border: '1px solid var(--border-glass)',
                      borderRadius: '8px',
                      background: 'rgba(0,0,0,0.1)'
                    }}>
                      {timelineData.media.map((mediaItem, idx) => (
                        <div key={idx} style={{ position: 'relative', height: '80px', borderRadius: '6px', overflow: 'hidden', border: '1px solid var(--border-glass)' }}>
                          {mediaItem.fileType === 'video' ? (
                            <video src={mediaItem.fileBase64} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <img src={mediaItem.fileBase64} alt="Previa" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveMedia(idx)}
                            style={{
                              position: 'absolute',
                              top: '4px',
                              right: '4px',
                              background: 'rgba(244, 63, 94, 0.85)',
                              border: 'none',
                              borderRadius: '50%',
                              color: 'white',
                              width: '18px',
                              height: '18px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer'
                            }}
                            title="Quitar archivo"
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddTimeline(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary" disabled={!timelineData.description.trim()}>
                  {timelineData.id ? 'Guardar Cambios' : 'Guardar Avance'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DOCUMENT SCANNER MODAL */}
      {showScanner && (
        <ScannerModal
          projectId={project.id}
          onClose={() => setShowScanner(false)}
          onSave={loadFiles}
        />
      )}

      {/* PRINTABLE CLIENT RECEIPT MODAL */}
      {showReceipt && (
        <ReceiptModal
          project={project}
          payment={showReceipt}
          onClose={() => {
            const hitoId = showReceipt.hitoId;
            if (hitoId) {
              const freshHito = project.paymentPlan.find(h => h.id === hitoId);
              if (freshHito) {
                setShowHitoPayments(freshHito);
              }
            }
            setShowReceipt(null);
          }}
        />
      )}

      {/* PRINTABLE EXPENSE RECEIPT MODAL */}
      {showExpenseReceipt && (
        <ExpenseReceiptModal
          project={project}
          transaction={showExpenseReceipt}
          onClose={() => setShowExpenseReceipt(null)}
        />
      )}

      {/* GESTIONAR COBROS (PAGOS PARCIALES) MODAL */}
      {showHitoPayments && (() => {
        // Always read the latest version of the milestone from project.paymentPlan if available
        const activeMilestone = (project.paymentPlan && project.paymentPlan.find(h => h.id === showHitoPayments.id)) || showHitoPayments;
        const rawPayments = activeMilestone.payments && Array.isArray(activeMilestone.payments)
          ? activeMilestone.payments
          : (activeMilestone.status === 'paid' ? [{ id: 'legacy', amount: activeMilestone.amount, date: activeMilestone.paidDate || activeMilestone.dueDate, method: 'Transferencia', files: [] }] : []);
        const milestonePayments = [...rawPayments].sort((a, b) => new Date(b.date) - new Date(a.date));
        const hitoTotalPaid = milestonePayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const hitoRemaining = Math.max(0, activeMilestone.amount - hitoTotalPaid);

        return (
          <div className="modal-overlay animate-fade-in">
            <div className="modal-content" style={{ maxWidth: '650px' }}>
              <div className="modal-header">
                <div style={{ textAlign: 'left' }}>
                  <h3 style={{ margin: 0 }}>Gestionar Cobros - Hito</h3>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{activeMilestone.name}</span>
                </div>
                <button className="btn-icon" onClick={() => setShowHitoPayments(null)}><X size={18} /></button>
              </div>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxHeight: '75vh', overflowY: 'auto' }}>
                
                {/* Milestone Balance Card */}
                <div style={{
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid var(--border-glass)',
                  borderRadius: '12px',
                  padding: '15px 20px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: '15px',
                  flexWrap: 'wrap'
                }}>
                  <div style={{ minWidth: '120px' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Monto del Hito</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '4px' }}>{formatCurrency(activeMilestone.amount)}</div>
                  </div>
                  <div style={{ minWidth: '120px' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Total Cobrado</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--primary-teal)', marginTop: '4px' }}>{formatCurrency(hitoTotalPaid)}</div>
                  </div>
                  <div style={{ minWidth: '120px' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>Saldo Pendiente</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 700, color: hitoRemaining > 0 ? 'var(--primary-cyan)' : 'var(--text-muted)', marginTop: '4px' }}>{formatCurrency(hitoRemaining)}</div>
                  </div>
                </div>

                {/* Form to add a new abono (Admins/Editors only and only if there's remaining balance) */}
                {userRole !== 'viewer' && hitoRemaining > 0 && (
                  <form onSubmit={handleSavePaymentSubmit} style={{ background: 'rgba(255, 109, 0, 0.02)', border: '1px dashed var(--border-glass-active)', padding: '18px', borderRadius: '12px', display: 'flex', flexDirection: 'column', gap: '15px' }}>
                    <h4 style={{ fontSize: '0.95rem', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>Registrar Nuevo Abono / Comprobante</h4>
                    
                    <div className="form-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '12px' }}>
                      <div className="form-group">
                        <label>Monto Recibido ($)</label>
                        <input
                          type="number"
                          className="form-control"
                          placeholder="Ej. 10000000"
                          value={newPayment.amount}
                          onChange={(e) => setNewPayment(prev => ({ ...prev, amount: e.target.value }))}
                          max={hitoRemaining}
                          required
                        />
                      </div>
                      
                      <div className="form-group">
                        <label>Fecha de Pago</label>
                        <input
                          type="date"
                          className="form-control"
                          value={newPayment.date}
                          onChange={(e) => setNewPayment(prev => ({ ...prev, date: e.target.value }))}
                          required
                        />
                      </div>

                      <div className="form-group">
                        <label>Método de Pago</label>
                        <select
                          className="form-control"
                          value={newPayment.method}
                          onChange={(e) => setNewPayment(prev => ({ ...prev, method: e.target.value }))}
                        >
                          <option value="Transferencia">Transferencia</option>
                          <option value="Efectivo">Efectivo</option>
                          <option value="Cheque">Cheque</option>
                          <option value="Consignación">Consignación</option>
                        </select>
                      </div>

                      <div className="form-group">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#60a5fa', fontWeight: 600, margin: 0, fontSize: '0.8rem' }}>
                            <Landmark size={13} /> Chequera / Caja de Destino:
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowNewChequeraInputHito(!showNewChequeraInputHito)}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--primary-cyan)',
                              fontSize: '0.72rem',
                              cursor: 'pointer',
                              padding: 0,
                              textDecoration: 'underline'
                            }}
                          >
                            {showNewChequeraInputHito ? '✕ Cancelar' : '+ Otra caja'}
                          </button>
                        </div>
                        {showNewChequeraInputHito ? (
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <input
                              type="text"
                              className="form-control"
                              placeholder="Ej. Bancolombia Empresas, Caja Duván"
                              value={newChequeraNameHito}
                              onChange={(e) => setNewChequeraNameHito(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  if (newChequeraNameHito.trim()) {
                                    const updated = saveNewChequera(newChequeraNameHito.trim());
                                    setChequerasList(updated);
                                    setNewPayment(prev => ({ ...prev, chequera: newChequeraNameHito.trim() }));
                                    setNewChequeraNameHito('');
                                    setShowNewChequeraInputHito(false);
                                  }
                                }
                              }}
                            />
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ padding: '6px 10px', fontSize: '0.8rem', whiteSpace: 'nowrap' }}
                              onClick={() => {
                                if (newChequeraNameHito.trim()) {
                                  const updated = saveNewChequera(newChequeraNameHito.trim());
                                  setChequerasList(updated);
                                  setNewPayment(prev => ({ ...prev, chequera: newChequeraNameHito.trim() }));
                                  setNewChequeraNameHito('');
                                  setShowNewChequeraInputHito(false);
                                }
                              }}
                            >
                              Guardar
                            </button>
                          </div>
                        ) : (
                          <select
                            className="form-control"
                            value={newPayment.chequera || ''}
                            onChange={(e) => {
                              if (e.target.value === '__add_new__') {
                                setShowNewChequeraInputHito(true);
                              } else {
                                setNewPayment(prev => ({ ...prev, chequera: e.target.value }));
                              }
                            }}
                          >
                            <option value="">-- Sin Chequera (En blanco) --</option>
                            {chequerasList.map((ch, idx) => (
                              <option key={idx} value={ch}>🏦 {ch}</option>
                            ))}
                            <option value="__add_new__">➕ Agregar nueva chequera / caja...</option>
                          </select>
                        )}
                      </div>
                    </div>

                    <div className="form-group">
                      <label>Comprobantes Adjuntos (PDF o Imagen)</label>
                      <input
                        type="file"
                        className="form-control"
                        accept="image/*,application/pdf"
                        multiple
                        onChange={handlePaymentFileChange}
                      />
                    </div>

                    {/* Form File Previews */}
                    {newPayment.files && newPayment.files.length > 0 && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '5px' }}>
                        {newPayment.files.map((file, idx) => (
                          <div key={idx} style={{ position: 'relative', height: '65px', width: '80px', borderRadius: '6px', overflow: 'hidden', border: '1px solid var(--border-glass)', background: 'rgba(0,0,0,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {file.fileType === 'pdf' ? (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', fontSize: '0.65rem', color: '#fda4af', fontWeight: 600 }}>
                                <span style={{ fontSize: '1rem' }}>📄</span>
                                <span style={{ textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap', maxWidth: '70px' }}>{file.fileName}</span>
                              </div>
                            ) : (
                              <img src={file.fileBase64} alt="comprobante" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemovePaymentFile(idx)}
                              style={{
                                position: 'absolute',
                                top: '2px',
                                right: '2px',
                                background: 'rgba(244,63,94,0.85)',
                                border: 'none',
                                borderRadius: '50%',
                                color: 'white',
                                width: '15px',
                                height: '15px',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: '8px',
                                cursor: 'pointer'
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <button 
                      type="submit" 
                      className={`btn ${isSubmittingHitoPayment ? 'btn-secondary' : showPaymentReloadSuccess ? 'btn-success' : 'btn-success'}`}
                      style={{ 
                        padding: '9px 12px', 
                        fontSize: '0.9rem', 
                        width: '100%', 
                        marginTop: '5px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px',
                        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
                      }}
                      disabled={isSubmittingHitoPayment}
                    >
                      {isSubmittingHitoPayment ? (
                        <>
                          <RefreshCw size={16} className="animate-spin" />
                          <span>Recargando y guardando cobro...</span>
                        </>
                      ) : showPaymentReloadSuccess ? (
                        <>
                          <Check size={16} />
                          <span>¡Cobro registrado y actualizado!</span>
                        </>
                      ) : (
                        <span>Registrar Cobro</span>
                      )}
                    </button>
                  </form>
                )}

                {/* Receipts list */}
                <div>
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '12px' }}>Historial de Cobros Recibidos</h4>
                  {milestonePayments.length === 0 ? (
                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center', padding: '20px 0' }}>
                      No se han registrado pagos para este hito.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      {milestonePayments.map((p, idx) => (
                        <div key={p.id || idx} style={{
                          background: 'rgba(255, 255, 255, 0.01)',
                          border: '1px solid var(--border-glass)',
                          borderRadius: '10px',
                          padding: '12px 15px'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--primary-teal)' }}>
                                  {formatCurrency(p.amount)}
                                </span>
                                <span style={{ fontSize: '0.75rem', background: 'rgba(255, 255, 255, 0.05)', padding: '2px 6px', borderRadius: '4px', color: 'var(--text-secondary)' }}>
                                  {p.method}
                                </span>
                                <span style={{ fontSize: '0.75rem', background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.25)', padding: '2px 8px', borderRadius: '4px', color: '#60a5fa', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                  <Landmark size={12} /> {p.chequera || 'Sin Asignar'}
                                </span>
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                                Fecha envío/pago: <strong>{p.date}</strong>
                              </div>
                            </div>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'flex-end' }}>
                              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                <button 
                                  className="btn btn-secondary" 
                                  style={{ padding: '4px 8px', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                                  onClick={() => {
                                    setShowReceipt({
                                      ...showHitoPayments,
                                      hitoId: showHitoPayments.id, // Store the hito ID to restore it when closing receipt
                                      id: p.id,
                                      paidDate: p.date,
                                      amount: p.amount,
                                      payments: [p] // Pass only this payment
                                    });
                                    setShowHitoPayments(null); // Close the gestionar cobros modal
                                  }}
                                >
                                  <Printer size={12} /> Recibo
                                </button>
                                {userRole !== 'viewer' && (
                                  <button 
                                    className="btn-icon" 
                                    style={{ padding: '4px', color: 'var(--primary-red)', background: 'transparent', border: 'none', cursor: 'pointer' }}
                                    onClick={() => handleDeletePayment(p.id)}
                                    title="Eliminar abono"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>

                              {/* Botón Ver Comprobante subido */}
                              {(() => {
                                const hasFile = (p.files && p.files.length > 0) || p.receiptBase64 || p.fileBase64;
                                const firstFile = p.files && p.files.length > 0 ? p.files[0] : null;
                                const fileData = firstFile?.fileBase64 || firstFile?.base64 || firstFile?.url || p.receiptBase64 || p.fileBase64;
                                const fileType = firstFile?.fileType || (fileData && (fileData.startsWith('data:application/pdf') || fileData.endsWith('.pdf')) ? 'pdf' : 'image');
                                const fileName = firstFile?.fileName || `Comprobante_Pago_${p.date || 'abono'}`;

                                if (!hasFile || !fileData) return null;

                                return (
                                  <button
                                    type="button"
                                    className="btn btn-secondary"
                                    style={{
                                      padding: '3px 8px',
                                      fontSize: '0.73rem',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      background: 'rgba(255, 109, 0, 0.08)',
                                      border: '1px solid rgba(255, 109, 0, 0.3)',
                                      color: 'var(--primary-cyan)',
                                      fontWeight: 600,
                                      cursor: 'pointer'
                                    }}
                                    title="Ver comprobante adjunto"
                                    onClick={() => {
                                      const w = window.open();
                                      if (fileType === 'pdf') {
                                        w.document.write(`<embed width="100%" height="100%" src="${fileData}" type="application/pdf" />`);
                                      } else {
                                        w.document.write(`<div style="background:#000; width:100vw; height:100vh; display:flex; align-items:center; justify-content:center;"><img src="${fileData}" style="max-width:100%; max-height:100vh;" /></div>`);
                                      }
                                      w.document.body.style.margin = '0';
                                      w.document.title = fileName;
                                    }}
                                  >
                                    <Eye size={12} /> Ver
                                  </button>
                                );
                              })()}
                            </div>
                          </div>

                          {/* Render files attached to this payment */}
                          {p.files && p.files.length > 0 && (
                            <div style={{ marginTop: '12px', borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '10px' }}>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '6px' }}>Comprobantes Adjuntos:</div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                                {p.files.map((file, fIdx) => (
                                  <div 
                                    key={fIdx} 
                                    onClick={() => {
                                      const w = window.open();
                                      if (file.fileType === 'pdf') {
                                        w.document.write(`<embed width="100%" height="100%" src="${file.fileBase64}" type="application/pdf" />`);
                                      } else {
                                        w.document.write(`<div style="background:#000; width:100vw; height:100vh; display:flex; align-items:center; justify-content:center;"><img src="${file.fileBase64}" style="max-width:100%; max-height:100vh;" /></div>`);
                                      }
                                      w.document.body.style.margin = '0';
                                      w.document.title = file.fileName || 'Comprobante';
                                    }}
                                    style={{
                                      background: 'rgba(255, 255, 255, 0.03)',
                                      border: '1px solid var(--border-glass)',
                                      borderRadius: '6px',
                                      padding: '6px 10px',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '8px',
                                      fontSize: '0.75rem',
                                      color: 'var(--text-primary)',
                                      cursor: 'pointer',
                                      transition: 'var(--transition-smooth)'
                                    }}
                                    onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--primary-cyan)'}
                                    onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border-glass)'}
                                  >
                                    <span>{file.fileType === 'pdf' ? '📄' : '🖼️'}</span>
                                    <span style={{ maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {file.fileName || `archivo_${fIdx + 1}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowHitoPayments(null)}>
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* ADD BUDGET ITEM MODAL */}
      {showAddBudgetItem && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '500px' }}>
            <div className="modal-header">
              <h3>{editingBudgetItemIndex !== null ? 'Editar Renglón Presupuestario' : 'Agregar Nuevo Renglón Presupuestario'}</h3>
              <button className="btn-icon" onClick={() => setShowAddBudgetItem(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleAddBudgetItemSubmit}>
              <div className="modal-body">
                <div className="form-group">
                  <label>Nombre del Renglón / Descripción</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ej. Carpintería de Aluminio, Red Eléctrica..."
                    value={newBudgetItem.name}
                    onChange={(e) => setNewBudgetItem(prev => ({ ...prev, name: e.target.value }))}
                    required
                  />
                </div>
                
                <div className="form-row">
                  <div className="form-group">
                    <label>Presupuesto Estimado ($)</label>
                    <input
                      type="number"
                      className="form-control"
                      placeholder="Ej. 12000000"
                      value={newBudgetItem.estimated}
                      onChange={handleEstimatedChange}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Categoría</label>
                    <select
                      className="form-control"
                      value={newBudgetItem.category}
                      onChange={(e) => setNewBudgetItem(prev => ({ ...prev, category: e.target.value }))}
                    >
                      <option value="materials">Materiales</option>
                      <option value="labor">Mano de Obra</option>
                      <option value="permits">Licencias/Otros</option>
                    </select>
                  </div>

                  <div className="form-group" style={{ gridColumn: 'span 2' }}>
                    <label>Asociar a Personal / Contratista (Opcional)</label>
                    <select
                      className="form-control"
                      value={newBudgetItem.personnelId || ''}
                      onChange={(e) => setNewBudgetItem(prev => ({ ...prev, personnelId: e.target.value }))}
                    >
                      <option value="">-- No asociar --</option>
                      {personnel.map(p => (
                        <option key={p.id} value={p.id}>
                          {p.name} - {p.jobTitle || 'Sin Cargo'} (Cédula: {p.documentId})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Reactive Percentage Calculator Widget */}
                  <div className="form-group" style={{ gridColumn: 'span 2', background: 'rgba(255,255,255,0.02)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border-glass)', marginTop: '5px' }}>
                    <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '5px', display: 'block' }}>
                      Calculadora de Presupuesto por %
                    </label>
                    <div className="budget-calc-container">
                      <div className="budget-calc-input-wrap">
                        <input
                          type="number"
                          className="form-control"
                          style={{ padding: '6px 10px', fontSize: '0.85rem' }}
                          placeholder="Porcentaje (ej: 8.5)"
                          min="0"
                          max="100"
                          step="0.1"
                          value={calcPercentage}
                          onChange={handleCalcPercentageChange}
                        />
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>%</span>
                      </div>
                      <div className="budget-calc-info">
                        De un total contratado de: <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(project.totalCost)}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddBudgetItem(false)}>
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  {editingBudgetItemIndex !== null ? 'Guardar Cambios' : 'Agregar Renglón'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* RESTRUCTURE PAYMENT PLAN MODAL */}
      {showEditPaymentPlan && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '750px' }}>
            <div className="modal-header">
              <h3>Reestructurar Pagos del Proyecto</h3>
              <button className="btn-icon" onClick={() => setShowEditPaymentPlan(false)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ maxHeight: '65vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <h4 style={{ fontSize: '0.95rem', color: 'var(--primary-cyan)' }}>Plan de Pagos Actual</h4>
                <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={handleAddTempPayment}>
                  <Plus size={14} /> Agregar Hito Pendiente
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {tempPaymentPlan.map((pay) => {
                  const isPaid = pay.status === 'paid';
                  return (
                    <div key={pay.id} style={{ display: 'flex', gap: '10px', alignItems: 'center', background: isPaid ? 'rgba(16,185,129,0.03)' : 'rgba(255,255,255,0.01)', padding: '10px', borderRadius: '8px', border: isPaid ? '1px dashed rgba(16,185,129,0.2)' : '1px solid var(--border-glass)' }}>
                      
                      {/* Name input */}
                      <div style={{ flex: 2 }}>
                        <input
                          type="text"
                          className="form-control"
                          value={pay.name}
                          onChange={(e) => handleTempPaymentChange(pay.id, 'name', e.target.value)}
                          placeholder="Concepto (ej: 50% Estructura)"
                          required
                        />
                      </div>

                      {/* Percentage */}
                      <div style={{ width: '85px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <input
                          type="number"
                          className="form-control"
                          value={pay.percentage}
                          onChange={(e) => handleTempPaymentChange(pay.id, 'percentage', e.target.value)}
                          placeholder="%"
                          min="0"
                          max="100"
                          step="0.01"
                          required
                        />
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>%</span>
                      </div>

                      {/* Due Date */}
                      <div style={{ flex: 1.2 }}>
                        <input
                          type="date"
                          className="form-control"
                          value={pay.dueDate || ''}
                          onChange={(e) => handleTempPaymentChange(pay.id, 'dueDate', e.target.value)}
                          required
                        />
                      </div>

                      {/* Amount input */}
                      <div style={{ width: '150px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>$</span>
                        <input
                          type="number"
                          className="form-control"
                          value={pay.amount !== undefined && pay.amount !== null ? pay.amount : ''}
                          onChange={(e) => handleTempPaymentChange(pay.id, 'amount', e.target.value)}
                          placeholder="Monto"
                          min="0"
                          required
                          style={isPaid ? { borderColor: 'rgba(16,185,129,0.3)', color: 'var(--primary-teal)', fontWeight: 600 } : {}}
                        />
                      </div>

                      {/* Action / Delete */}
                      <div style={{ width: '90px', display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}>
                        {isPaid && (
                          <span className="badge badge-completed" style={{ fontSize: '0.65rem', padding: '3px 6px' }}>Cobrado</span>
                        )}
                        <button 
                          type="button" 
                          className="btn-icon" 
                          style={{ padding: '6px', color: 'var(--primary-red)', background: 'rgba(244,63,94,0.05)', borderColor: 'rgba(244,63,94,0.1)' }}
                          onClick={() => handleRemoveTempPayment(pay.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Percentages validation display */}
              {(() => {
                const totalTempPct = tempPaymentPlan.reduce((sum, p) => sum + (parseFloat(p.percentage) || 0), 0);
                const totalTempAmount = tempPaymentPlan.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
                const isPlanValid = Math.abs(totalTempPct - 100) < 0.1 || totalTempAmount === project.totalCost;
                return (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '15px', padding: '10px 15px', borderRadius: '8px', background: isPlanValid ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)', border: isPlanValid ? '1px solid rgba(16,185,129,0.2)' : '1px solid rgba(245,158,11,0.2)' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                      Total Distribuido del Plan:
                    </span>
                    <span style={{ fontWeight: 700, fontSize: '0.95rem', color: isPlanValid ? 'var(--primary-teal)' : 'var(--primary-orange)' }}>
                      {totalTempPct.toFixed(2)}% / 100% {isPlanValid ? '✓ Listo' : '⚠️ Pendiente'}
                    </span>
                  </div>
                );
              })()}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowEditPaymentPlan(false)}>
                Cancelar
              </button>
              <button type="button" className="btn btn-primary" onClick={handleSavePaymentPlan}>
                Guardar Reestructuración
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT PROJECT MODAL */}
      {showEditProject && (
        <ProjectForm
          project={project}
          onClose={() => handleToggleEditProject(false)}
          onSave={async (updatedProj) => {
            await onUpdate(updatedProj, { rethrow: true, keepModalOpen: true, silent: true });
          }}
        />
      )}

      {/* DOCUMENT VIEWER MODAL */}
      {activeViewDocument && (
        <div className="modal-overlay" style={{ zIndex: 1100 }}>
          <div className="modal-content" style={{ maxWidth: '800px', background: 'var(--bg-secondary)' }}>
            <div className="modal-header">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <FileText size={20} style={{ color: 'var(--primary-cyan)' }} />
                {isEditingDoc ? 'Editar Datos del Documento' : 'Visualizador de Documentos'}
              </h3>
              <button 
                type="button"
                className="btn-icon" 
                onClick={() => { 
                  setActiveViewDocument(null); 
                  setIsEditingDoc(false); 
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
              {isEditingDoc ? (
                <form onSubmit={handleSaveDocMetadata} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  <div className="form-group">
                    <label>Nombre del Documento / Contrato</label>
                    <input 
                      type="text" 
                      className="form-control"
                      value={editingDocData.name}
                      onChange={(e) => setEditingDocData({ ...editingDocData, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Tipo de Documento</label>
                    <select 
                      className="form-control"
                      value={editingDocData.type}
                      onChange={(e) => setEditingDocData({ ...editingDocData, type: e.target.value })}
                    >
                      <option value="contract">Contrato de Cliente</option>
                      <option value="provider_contract">Contrato de Proveedor / Contratista</option>
                      <option value="insurance">Pólizas / Seguros</option>
                      <option value="payment_receipt">Comprobante de Pago</option>
                      <option value="blueprint">Plano / Diseño</option>
                      <option value="permit">Licencia o Permiso</option>
                      <option value="other">Otro Documento</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Reemplazar Archivo / Versión de Plano (Opcional)</label>
                    <input 
                      type="file" 
                      className="form-control"
                      accept="image/*,application/pdf"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const base64 = await fileToBase64(file);
                          setEditingDocData(prev => ({ ...prev, fileBase64: base64 }));
                        }
                      }}
                    />
                    {editingDocData.fileBase64 && (
                      <span style={{ fontSize: '0.75rem', color: '#34d399', marginTop: '4px', display: 'block' }}>
                        ✓ Archivo nuevo seleccionado y listo para guardar
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                    <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
                      <Save size={16} /> Guardar Cambios
                    </button>
                    <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setIsEditingDoc(false)}>
                      Cancelar
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(255,255,255,0.01)', padding: '10px 15px', borderRadius: '8px', border: '1px solid var(--border-glass)' }}>
                    <div>
                      <h4 style={{ color: 'var(--text-primary)', fontWeight: 700, fontSize: '1rem' }}>{activeViewDocument.name}</h4>
                      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>Subido el: {activeViewDocument.uploadDate}</p>
                    </div>
                    {(() => {
                      const badge = getDocTypeBadge(activeViewDocument.type);
                      return (
                        <span className="badge" style={{ fontSize: '0.75rem', background: badge.bg, color: badge.color, padding: '4px 10px' }}>
                          {badge.label}
                        </span>
                      );
                    })()}
                  </div>

                  <div style={{ 
                    background: '#0b0f19', 
                    borderRadius: '8px', 
                    border: '1px solid var(--border-glass)',
                    minHeight: '350px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    position: 'relative',
                    padding: '10px'
                  }}>
                    {activeViewDocument.fileBase64.startsWith('data:application/pdf') ? (
                      <embed 
                        src={activeViewDocument.fileBase64} 
                        type="application/pdf" 
                        width="100%" 
                        height="450px" 
                        style={{ borderRadius: '6px', border: 'none' }}
                      />
                    ) : activeViewDocument.fileBase64.startsWith('data:image/') ? (
                      <img 
                        src={activeViewDocument.fileBase64} 
                        alt={activeViewDocument.name} 
                        style={{ maxWidth: '100%', maxHeight: '480px', objectFit: 'contain', borderRadius: '6px' }}
                      />
                    ) : (
                      <div style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
                        <Info size={36} style={{ color: 'var(--text-muted)', marginBottom: '10px' }} />
                        <p style={{ fontSize: '0.85rem' }}>La vista previa no está disponible para este formato.</p>
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
                    <a 
                      href={activeViewDocument.fileBase64} 
                      download={activeViewDocument.name}
                      className="btn btn-secondary" 
                      style={{ padding: '8px 16px', fontSize: '0.85rem', flex: 1, textDecoration: 'none', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                    >
                      <Download size={15} /> Descargar
                    </a>
                    {userRole !== 'viewer' && (
                      <>
                        <button 
                          type="button" 
                          className="btn btn-secondary" 
                          style={{ padding: '8px 16px', fontSize: '0.85rem', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                          onClick={() => {
                            setIsEditingDoc(true);
                            setEditingDocData({
                              name: activeViewDocument.name,
                              type: activeViewDocument.type
                            });
                          }}
                        >
                          <Edit3 size={15} /> Editar Datos
                        </button>
                        <button 
                          type="button" 
                          className="btn btn-danger" 
                          style={{ padding: '8px 16px', fontSize: '0.85rem', flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                          onClick={async () => {
                            if (await window.confirmDialog('¿Estás seguro de eliminar este documento del expediente?')) {
                              await deleteItem('documents', activeViewDocument.id);
                              setActiveViewDocument(null);
                              await loadFiles();
                            }
                          }}
                        >
                          <Trash2 size={15} /> Eliminar
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
      {/* PHASE MANAGER MODAL */}
      {showPhaseManager && (
        <div className="modal-overlay" style={{ zIndex: 1200 }}>
          <div className="modal-content" style={{ maxWidth: '700px' }}>
            <div className="modal-header">
              <h3>Gestionar Cronograma de Fases</h3>
              <button className="btn-icon" onClick={() => setShowPhaseManager(false)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
                  Define las fases de la obra para hacer un seguimiento detallado de avances.
                </p>
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  style={{ padding: '6px 12px', fontSize: '0.8rem' }} 
                  onClick={() => setTempPhases(prev => [...prev, { id: `phase_${new Date().getTime()}`, name: '', startDate: '', endDate: '', progress: 0 }])}
                >
                  <Plus size={14} /> Agregar Fase
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {tempPhases.map((phase) => (
                  <div key={phase.id} style={{ display: 'flex', gap: '10px', alignItems: 'center', background: 'rgba(255,255,255,0.01)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-glass)', flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 200px' }}>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Nombre de la fase (ej: Cimentación)"
                        value={phase.name}
                        onChange={(e) => setTempPhases(prev => prev.map(p => p.id === phase.id ? { ...p, name: e.target.value } : p))}
                        required
                      />
                    </div>
                    <div style={{ flex: '1 1 120px' }}>
                      <input
                        type="date"
                        className="form-control"
                        value={phase.startDate}
                        onChange={(e) => setTempPhases(prev => prev.map(p => p.id === phase.id ? { ...p, startDate: e.target.value } : p))}
                      />
                    </div>
                    <div style={{ flex: '1 1 120px' }}>
                      <input
                        type="date"
                        className="form-control"
                        value={phase.endDate}
                        onChange={(e) => setTempPhases(prev => prev.map(p => p.id === phase.id ? { ...p, endDate: e.target.value } : p))}
                      />
                    </div>
                    <button 
                      type="button" 
                      className="btn-icon" 
                      style={{ padding: '6px', color: 'var(--primary-red)', background: 'rgba(244,63,94,0.05)', borderColor: 'rgba(244,63,94,0.1)' }}
                      onClick={() => setTempPhases(prev => prev.filter(p => p.id !== phase.id))}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                {tempPhases.length === 0 && (
                  <div style={{ padding: '15px', textAlign: 'center', background: 'rgba(255,255,255,0.02)', borderRadius: '8px', color: 'var(--text-secondary)' }}>
                    No hay fases definidas. Agrega fases para organizar el cronograma.
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setShowPhaseManager(false)}>
                Cancelar
              </button>
              <button 
                type="button" 
                className="btn btn-primary" 
                onClick={async () => {
                  const hasEmpty = tempPhases.some(p => !p.name.trim());
                  if (hasEmpty) {
                    alert('Por favor dale un nombre a todas las fases.');
                    return;
                  }
                  const { progress: autoProgress, status: autoStatus } = calculateProjectProgressAndStatus(project, tempPhases);
                  await onUpdate({
                    ...project,
                    phases: tempPhases,
                    progress: autoProgress,
                    status: autoStatus
                  });
                  setShowPhaseManager(false);
                }}
              >
                Guardar Cronograma
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
