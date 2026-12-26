import React, { useState, useMemo } from 'react';
import {
  Package,
  Recycle,
  Plus,
  Search,
  MapPin,
  Calendar,
  DollarSign,
  User,
  Store,
  Edit3,
  Trash2,
  X,
  ArrowRightLeft,
  Eye,
  Printer,
  RotateCcw,
  HardHat,
  Image as ImageIcon,
  AlertTriangle,
  History,
  BookmarkCheck,
  Landmark,
  Truck,
  Wallet
} from 'lucide-react';
import { getChequerasList, saveNewChequera } from '../utils/chequeras';

const CATEGORIES = [
  { value: 'materiales', label: 'Materiales de Construcción', icon: '🧱' },
  { value: 'herramientas', label: 'Herramientas', icon: '🛠️' },
  { value: 'equipos', label: 'Maquinaria y Equipos', icon: '⚙️' },
  { value: 'acabados', label: 'Acabados, Pisos y Pinturas', icon: '🎨' },
  { value: 'electricos', label: 'Eléctricos e Hidrosanitarios', icon: '⚡' },
  { value: 'seguridad', label: 'Seguridad y Dotación', icon: '🦺' },
  { value: 'otros', label: 'Otros Insumos', icon: '📦' }
];

const UNITS = [
  'unidades',
  'bloques',
  'ladrillos',
  'bultos',
  'm²',
  'm³',
  'metros',
  'galones',
  'cuñetes',
  'kg',
  'cajas',
  'rollos',
  'varillas',
  'láminas',
  'juegos'
];

const CONDITIONS = [
  { value: 'nuevo', label: 'Nuevo / Sellado' },
  { value: 'buen_estado', label: 'Abierto / Buen Estado' },
  { value: 'usado', label: 'Usado / Recuperable' },
  { value: 'reparacion', label: 'Requiere Mantenimiento' }
];

const formatCurrency = (value) => {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0
  }).format(Number(value) || 0);
};

export default function InventoryManager({
  inventoryItems = [],
  projects = [],
  contacts = [],
  personnel = [],
  userRole = 'viewer',
  onSaveItem,
  onDeleteItem,
  onLogTransaction,
  onUpdateProject
}) {
  const canEdit = userRole === 'admin' || userRole === 'editor';
  const isAdmin = userRole === 'admin';

  // View & Filter State
  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'purchase' | 'reservation' | 'surplus' | 'movements'
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterLocation, setFilterLocation] = useState('all');
  const [filterSourceProject, setFilterSourceProject] = useState('all');

  // Chequeras list
  const [chequerasList, setChequerasList] = useState(() => getChequerasList());
  const [showNewChequeraInput, setShowNewChequeraInput] = useState(false);
  const [newChequeraName, setNewChequeraName] = useState('');

  // Modals
  const [itemModal, setItemModal] = useState(null);
  const [movementModal, setMovementModal] = useState(null);
  const [supplierPayModal, setSupplierPayModal] = useState(null); // For paying balance on a reservation (apartado)
  const [detailModalItem, setDetailModalItem] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const getCategoryInfo = (val) => CATEGORIES.find((c) => c.value === val) || CATEGORIES[6];
  const getConditionLabel = (val) => CONDITIONS.find((c) => c.value === val)?.label || val || 'Nuevo';

  const getStatusBadge = (status, quantity, originType) => {
    if (quantity <= 0 || status === 'depleted') {
      return (
        <span className="badge" style={{ background: 'rgba(148, 163, 184, 0.16)', color: 'var(--text-muted)', border: '1px solid rgba(148,163,184,0.3)' }}>
          {originType === 'reservation' ? 'Retirado 100%' : 'Agotado'}
        </span>
      );
    }
    switch (status) {
      case 'available':
        return (
          <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
            {originType === 'reservation' ? 'Por Retirar' : 'Disponible'}
          </span>
        );
      case 'in_use':
        return <span className="badge" style={{ background: 'rgba(6, 182, 212, 0.15)', color: 'var(--primary-cyan)', border: '1px solid rgba(6, 182, 212, 0.35)' }}>En Uso / Obra</span>;
      case 'damaged':
        return <span className="badge" style={{ background: 'rgba(244, 63, 94, 0.15)', color: '#f43f5e', border: '1px solid rgba(244, 63, 94, 0.35)' }}>Dañado / Mant.</span>;
      default:
        return <span className="badge">{status}</span>;
    }
  };

  // Distinct locations for filter dropdown
  const uniqueLocations = useMemo(() => {
    const set = new Set();
    inventoryItems.forEach((it) => {
      if (it.currentLocation && it.currentLocation.trim()) {
        set.add(it.currentLocation.trim());
      }
    });
    return Array.from(set).sort();
  }, [inventoryItems]);

  // Distinct source projects (from surplus items)
  const surplusProjects = useMemo(() => {
    const map = new Map();
    inventoryItems.forEach((it) => {
      if (it.originType === 'surplus' && it.sourceProjectName) {
        map.set(it.sourceProjectName, it.sourceProjectName);
      }
    });
    return Array.from(map.values()).sort();
  }, [inventoryItems]);

  // KPIs
  const kpis = useMemo(() => {
    const totalCount = inventoryItems.length;
    const totalValue = inventoryItems.reduce((sum, it) => {
      const remVal = (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0);
      return sum + (remVal > 0 ? remVal : (Number(it.quantity) > 0 ? Number(it.totalPrice) || 0 : 0));
    }, 0);

    const reservationItems = inventoryItems.filter((it) => it.originType === 'reservation');
    const reservationPaid = reservationItems.reduce((sum, it) => sum + (Number(it.amountPaid) || 0), 0);
    const reservationBalance = reservationItems.reduce((sum, it) => sum + Math.max(0, (Number(it.totalPrice) || 0) - (Number(it.amountPaid) || 0)), 0);

    const surplusItems = inventoryItems.filter((it) => it.originType === 'surplus');
    const surplusValue = surplusItems.reduce((sum, it) => sum + ((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0) || (Number(it.quantity) > 0 ? Number(it.totalPrice) || 0 : 0)), 0);

    const depletedCount = inventoryItems.filter((it) => (Number(it.quantity) || 0) <= 0 || it.status === 'depleted').length;

    return {
      totalCount,
      totalValue,
      reservationCount: reservationItems.length,
      reservationPaid,
      reservationBalance,
      surplusCount: surplusItems.length,
      surplusValue,
      depletedCount
    };
  }, [inventoryItems]);

  // Filtered items
  const filteredItems = useMemo(() => {
    return inventoryItems.filter((it) => {
      if (activeTab === 'purchase' && it.originType !== 'purchase') return false;
      if (activeTab === 'reservation' && it.originType !== 'reservation') return false;
      if (activeTab === 'surplus' && it.originType !== 'surplus') return false;
      if (filterCategory !== 'all' && it.category !== filterCategory) return false;
      if (filterStatus === 'depleted') {
        if ((Number(it.quantity) || 0) > 0 && it.status !== 'depleted') return false;
      } else if (filterStatus !== 'all' && it.status !== filterStatus) {
        return false;
      }
      if (filterLocation !== 'all' && (it.currentLocation || '').trim() !== filterLocation) return false;
      if (filterSourceProject !== 'all' && (it.sourceProjectName || '') !== filterSourceProject) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hit =
          (it.name || '').toLowerCase().includes(q) ||
          (it.code || '').toLowerCase().includes(q) ||
          (it.supplierName || '').toLowerCase().includes(q) ||
          (it.supplierAddress || '').toLowerCase().includes(q) ||
          (it.currentLocation || '').toLowerCase().includes(q) ||
          (it.locationAddress || '').toLowerCase().includes(q) ||
          (it.sourceProjectName || '').toLowerCase().includes(q) ||
          (it.custodian || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [inventoryItems, activeTab, filterCategory, filterStatus, filterLocation, filterSourceProject, searchQuery]);

  // All movements across all items
  const allMovements = useMemo(() => {
    const list = [];
    inventoryItems.forEach((it) => {
      (it.movements || []).forEach((mv) => {
        list.push({
          ...mv,
          itemId: it.id,
          itemName: it.name,
          itemCode: it.code,
          itemUnit: it.unit,
          originType: it.originType
        });
      });
    });
    return list.sort((a, b) => new Date(b.date || b.createdAt || 0) - new Date(a.date || a.createdAt || 0));
  }, [inventoryItems]);

  // Compress image helper
  const handlePhotoUpload = (file, onLoaded) => {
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
          const maxDim = 1100;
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
          onLoaded(canvas.toDataURL('image/jpeg', 0.76));
        };
      } else {
        onLoaded(result);
      }
    };
    reader.readAsDataURL(file);
  };

  // Open Modal for New Purchase, New Reservation (Apartado), or New Surplus
  const openNewItemModal = (originType = 'purchase') => {
    const today = new Date().toISOString().split('T')[0];
    const prefix = originType === 'surplus' ? 'SOB' : originType === 'reservation' ? 'APT' : 'INV';
    setItemModal({
      id: null,
      code: `${prefix}-${String(inventoryItems.length + 1).padStart(3, '0')}`,
      name: '',
      originType,
      category: 'materiales',
      quantity: originType === 'reservation' ? 1000 : 1,
      reservedQuantity: originType === 'reservation' ? 1000 : 0,
      withdrawnQuantity: 0,
      unit: originType === 'reservation' ? 'bloques' : 'unidades',
      unitPrice: '',
      totalPrice: '',
      amountPaid: '',
      supplierPayments: [],
      purchaseDate: today,
      supplierName: '',
      supplierPhone: '',
      supplierAddress: '',
      currentLocation: originType === 'reservation' ? 'En Proveedor / Ladrillera (Apartado)' : 'Bodega Principal',
      locationAddress: '',
      custodian: '',
      sourceProjectId: '',
      sourceProjectName: '',
      condition: originType === 'surplus' ? 'buen_estado' : 'nuevo',
      status: 'available',
      photoBase64: '',
      notes: '',
      movements: [],
      // Ledger expense integration options (only on creation)
      logAsExpense: originType !== 'surplus',
      chequera: chequerasList[0] || 'Bancolombia Empresas',
      paymentMethod: 'Transferencia'
    });
    setShowNewChequeraInput(false);
    setNewChequeraName('');
  };

  // Submit Item Create / Edit
  const handleSubmitItem = async (e) => {
    e.preventDefault();
    if (!itemModal?.name?.trim()) return alert('Ingresa el nombre del material o artículo.');
    if (itemModal.originType === 'surplus' && !itemModal.sourceProjectName?.trim() && !itemModal.sourceProjectId) {
      return alert('Indica de qué obra sobró este material.');
    }
    if (itemModal.originType === 'reservation' && !itemModal.supplierName?.trim()) {
      return alert('Ingresa el nombre de la ladrillera o proveedor donde haces el apartado.');
    }

    const isNew = !itemModal.id;
    const qty = Math.max(0, parseFloat(itemModal.quantity) || 0);
    const uPrice = Math.max(0, parseFloat(itemModal.unitPrice) || 0);
    const tPrice = uPrice > 0 ? Math.round(qty * uPrice) : (parseFloat(itemModal.totalPrice) || 0);

    let resolvedSourceName = itemModal.sourceProjectName || '';
    if (itemModal.sourceProjectId) {
      const foundProj = projects.find((p) => String(p.id) === String(itemModal.sourceProjectId));
      if (foundProj) resolvedSourceName = foundProj.name;
    }

    let amountPaid = Number(itemModal.amountPaid) || 0;
    let supplierPayments = Array.isArray(itemModal.supplierPayments) ? [...itemModal.supplierPayments] : [];
    let expenseToLog = null;
    const chequera = (itemModal.chequera || chequerasList[0] || 'Bancolombia Empresas').trim();

    if (isNew) {
      if (itemModal.originType === 'purchase') {
        amountPaid = tPrice;
        if (itemModal.logAsExpense && tPrice > 0) {
          const txId = `tx_inv_${Date.now()}`;
          expenseToLog = {
            id: txId,
            projectId: 'general',
            projectName: 'Inventario / Bodega',
            type: 'expense',
            category: 'materials',
            chequera,
            account: chequera,
            method: itemModal.paymentMethod || 'Transferencia',
            description: `Compra Inventario: ${qty} ${itemModal.unit} de ${itemModal.name.trim()}${itemModal.supplierName ? ` (Proveedor: ${itemModal.supplierName.trim()})` : ''} [Chequera: ${chequera}]`,
            amount: tPrice,
            date: itemModal.purchaseDate || new Date().toISOString().split('T')[0],
            receiptBase64: itemModal.photoBase64 || null
          };
        }
      } else if (itemModal.originType === 'reservation') {
        const initAbono = Math.max(0, parseFloat(itemModal.amountPaid) || 0);
        amountPaid = initAbono;
        if (initAbono > 0) {
          const txId = `tx_apt_${Date.now()}`;
          supplierPayments = [
            {
              id: `sp_${Date.now()}`,
              amount: initAbono,
              date: itemModal.purchaseDate || new Date().toISOString().split('T')[0],
              method: itemModal.paymentMethod || 'Transferencia',
              chequera,
              notes: `Abono inicial por apartado de ${qty} ${itemModal.unit}`,
              receiptBase64: itemModal.photoBase64 || '',
              txId
            }
          ];
          if (itemModal.logAsExpense) {
            expenseToLog = {
              id: txId,
              projectId: 'general',
              projectName: `Apartado: ${itemModal.supplierName.trim()}`,
              type: 'expense',
              category: 'materials',
              chequera,
              account: chequera,
              method: itemModal.paymentMethod || 'Transferencia',
              description: `Apartado Proveedor (${itemModal.supplierName.trim()}): Abono inicial por ${qty} ${itemModal.unit} de ${itemModal.name.trim()} [Chequera: ${chequera}]`,
              amount: initAbono,
              date: itemModal.purchaseDate || new Date().toISOString().split('T')[0],
              receiptBase64: itemModal.photoBase64 || null
            };
          }
        }
      }
    }

    const existingMovements = Array.isArray(itemModal.movements) ? itemModal.movements : [];
    const nextMovements = isNew
      ? [
          {
            id: `mv_${Date.now()}`,
            type: itemModal.originType === 'surplus' ? 'surplus_in' : itemModal.originType === 'reservation' ? 'reservation_in' : 'in',
            date: itemModal.purchaseDate || new Date().toISOString().split('T')[0],
            quantity: qty,
            location: itemModal.currentLocation || (itemModal.originType === 'reservation' ? `Proveedor: ${itemModal.supplierName}` : 'Bodega Principal'),
            address: itemModal.locationAddress || itemModal.supplierAddress || '',
            custodian: itemModal.custodian || '',
            notes:
              itemModal.originType === 'surplus'
                ? `Ingreso como sobrante de obra: ${resolvedSourceName}`
                : itemModal.originType === 'reservation'
                ? `Apartado en ${itemModal.supplierName}: ${qty} ${itemModal.unit} (Abonado: ${formatCurrency(amountPaid)})`
                : `Compra directa a ${itemModal.supplierName || 'Proveedor'} (${formatCurrency(tPrice)})`
          }
        ]
      : existingMovements;

    const payload = {
      ...itemModal,
      quantity: qty,
      reservedQuantity: itemModal.originType === 'reservation' ? (isNew ? qty : Number(itemModal.reservedQuantity) || qty) : 0,
      withdrawnQuantity: itemModal.originType === 'reservation' ? (isNew ? 0 : Number(itemModal.withdrawnQuantity) || 0) : 0,
      unitPrice: uPrice,
      totalPrice: tPrice,
      amountPaid,
      supplierPayments,
      locationAddress: itemModal.locationAddress || (itemModal.originType === 'reservation' ? itemModal.supplierAddress : ''),
      sourceProjectName: itemModal.originType === 'surplus' ? resolvedSourceName : '',
      sourceProjectId: itemModal.originType === 'surplus' ? (itemModal.sourceProjectId || null) : null,
      status: qty <= 0 ? 'depleted' : itemModal.status,
      movements: nextMovements
    };

    // Clean UI-only fields before persisting
    delete payload.logAsExpense;
    delete payload.chequera;
    delete payload.paymentMethod;

    setIsSaving(true);
    try {
      await onSaveItem(payload);
      if (expenseToLog && typeof onLogTransaction === 'function') {
        await onLogTransaction(expenseToLog);
      }
      setItemModal(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Submit Additional Payment (Abono) to Supplier for an Apartado -> Auto Expense in Caja!
  const handleSubmitSupplierPayment = async (e) => {
    e.preventDefault();
    if (!supplierPayModal) return;
    const { item, amount, date, method, chequera, notes, receiptBase64, logAsExpense } = supplierPayModal;
    const amt = parseFloat(amount) || 0;
    if (amt <= 0) return alert('Ingresa un monto de abono válido.');

    const chosenChequera = (chequera || chequerasList[0] || 'Bancolombia Empresas').trim();
    const txId = `tx_apt_${Date.now()}`;
    const newPay = {
      id: `sp_${Date.now()}`,
      amount: amt,
      date: date || new Date().toISOString().split('T')[0],
      method: method || 'Transferencia',
      chequera: chosenChequera,
      notes: notes?.trim() || 'Abono a apartado de proveedor',
      receiptBase64: receiptBase64 || '',
      txId
    };

    const nextPayments = [newPay, ...(item.supplierPayments || [])];
    const nextAmountPaid = (Number(item.amountPaid) || 0) + amt;

    setIsSaving(true);
    try {
      await onSaveItem({
        ...item,
        amountPaid: nextAmountPaid,
        supplierPayments: nextPayments
      });

      if (logAsExpense && typeof onLogTransaction === 'function') {
        await onLogTransaction({
          id: txId,
          projectId: 'general',
          projectName: `Apartado: ${item.supplierName || item.name}`,
          type: 'expense',
          category: 'materials',
          chequera: chosenChequera,
          account: chosenChequera,
          method: method || 'Transferencia',
          description: `Abono Apartado (${item.supplierName || 'Proveedor'}): ${item.name}${notes ? ` - ${notes.trim()}` : ''} [Chequera: ${chosenChequera}]`,
          amount: amt,
          date: newPay.date,
          receiptBase64: receiptBase64 || null
        });
      }

      setSupplierPayModal(null);
      window.showToast?.('Abono al proveedor registrado y descontado de Caja', 'success');
    } finally {
      setIsSaving(false);
    }
  };

  // Submit Movement / Transfer / Usage (with Project Budget Allocation & optional Cash Expense on restock!)
  const handleSubmitMovement = async (e) => {
    e.preventDefault();
    if (!movementModal) return;
    const {
      item,
      type,
      qty,
      targetLocation,
      targetAddress,
      targetProjectId,
      targetBudgetItemIdx,
      chargeToProjectBudget,
      allocationValue,
      restockLogExpense,
      restockCost,
      restockChequera,
      custodian,
      date,
      notes
    } = movementModal;

    const moveQty = parseFloat(qty) || 0;
    if (type !== 'transfer' && moveQty <= 0) {
      return alert('Ingresa una cantidad válida mayor a 0.');
    }

    let nextQty = Number(item.quantity) || 0;
    let nextReservedQty = Number(item.reservedQuantity) || 0;
    let nextWithdrawnQty = Number(item.withdrawnQuantity) || 0;
    let nextLocation = item.currentLocation;
    let nextAddress = item.locationAddress;
    let nextCustodian = custodian?.trim() || item.custodian;
    let nextStatus = item.status;
    let destLabel = targetLocation;

    const targetProject = targetProjectId ? projects.find((p) => String(p.id) === String(targetProjectId)) : null;
    if (targetProject) {
      destLabel = `Obra: ${targetProject.name}`;
    }

    if (type === 'in') {
      nextQty += moveQty;
      if (item.originType === 'reservation') {
        nextReservedQty += moveQty;
      }
      if (nextStatus === 'depleted' && nextQty > 0) nextStatus = 'available';
    } else if (type === 'out') {
      if (moveQty > nextQty) {
        return alert(`No hay suficiente stock disponible. Disponible actual: ${nextQty} ${item.unit}.`);
      }
      nextQty = Math.max(0, nextQty - moveQty);
      if (item.originType === 'reservation') {
        nextWithdrawnQty += moveQty;
      }
      if (nextQty === 0) nextStatus = 'depleted';
    } else if (type === 'transfer') {
      nextLocation = destLabel || targetLocation || item.currentLocation;
      nextAddress = targetAddress !== undefined ? targetAddress : item.locationAddress;
      if (targetProject) {
        nextStatus = 'in_use';
      } else if (nextLocation.toLowerCase().includes('bodega')) {
        nextStatus = 'available';
      }
    }

    const allocatedAmount =
      type === 'out' && targetProject && chargeToProjectBudget
        ? (parseFloat(allocationValue) || Math.round(moveQty * (Number(item.unitPrice) || 0)))
        : 0;

    const selectedBudgetItem =
      targetProject && targetProject.budgetItems && targetProject.budgetItems[targetBudgetItemIdx]
        ? targetProject.budgetItems[targetBudgetItemIdx]
        : null;

    const originText =
      item.originType === 'reservation'
        ? `Apartado en ${item.supplierName || 'Proveedor'}`
        : item.originType === 'surplus'
        ? `Sobrante de ${item.sourceProjectName || 'Obra anterior'}`
        : 'Inventario / Bodega';

    const newMovement = {
      id: `mv_${Date.now()}`,
      type, // 'in' | 'out' | 'transfer'
      date: date || new Date().toISOString().split('T')[0],
      quantity: type === 'transfer' ? nextQty : moveQty,
      value: allocatedAmount,
      projectId: targetProject ? targetProject.id : null,
      projectName: targetProject ? targetProject.name : '',
      budgetItemName: selectedBudgetItem ? selectedBudgetItem.name : '',
      location: destLabel || nextLocation || '',
      address: targetAddress || nextAddress || '',
      custodian: nextCustodian || '',
      notes:
        notes?.trim() ||
        (type === 'transfer'
          ? `Traslado a ${destLabel || nextLocation}`
          : type === 'out'
          ? targetProject
            ? `Invertido en ${targetProject.name}${selectedBudgetItem ? ` (${selectedBudgetItem.name})` : ''} · Valor: ${formatCurrency(allocatedAmount)}`
            : `Retiro / salida de inventario`
          : 'Reabastecimiento / Entrada')
    };

    const nextTotalPrice =
      item.originType === 'reservation'
        ? item.totalPrice
        : Math.round(nextQty * (Number(item.unitPrice) || 0));

    setIsSaving(true);
    try {
      // 1. Update inventory item
      await onSaveItem({
        ...item,
        quantity: nextQty,
        reservedQuantity: nextReservedQty,
        withdrawnQuantity: nextWithdrawnQty,
        totalPrice: nextTotalPrice,
        currentLocation: nextLocation,
        locationAddress: nextAddress,
        custodian: nextCustodian,
        status: nextStatus,
        movements: [newMovement, ...(item.movements || [])]
      });

      // 2. If material is used/invested in a Project -> allocate cost to that project's budget WITHOUT double-deducting Chequera!
      if (type === 'out' && targetProject && chargeToProjectBudget && allocatedAmount > 0) {
        const budgetNamePrefix = selectedBudgetItem ? `${selectedBudgetItem.name} || ` : '';
        const allocationTx = {
          id: `tx_alloc_${Date.now()}`,
          projectId: targetProject.id,
          projectName: targetProject.name,
          type: 'inventory_allocation', // Counts in project budget & project profitability, does NOT double-deduct cash/chequera!
          category: selectedBudgetItem?.category || 'materials',
          budgetItemId: selectedBudgetItem?.id || null,
          budgetItemName: selectedBudgetItem?.name || null,
          chequera: '',
          account: '',
          method: 'Inventario',
          description: `${budgetNamePrefix}Material invertido (${originText}): ${moveQty} ${item.unit} de ${item.name}${notes?.trim() ? ` - ${notes.trim()}` : ''} (Obra: ${targetProject.name})`,
          amount: allocatedAmount,
          date: newMovement.date,
          receiptBase64: null
        };

        if (typeof onLogTransaction === 'function') {
          await onLogTransaction(allocationTx);
        }

        if (selectedBudgetItem && typeof onUpdateProject === 'function') {
          const updatedBudgetItems = (targetProject.budgetItems || []).map((b, idx) =>
            idx === Number(targetBudgetItemIdx) ? { ...b, actual: (Number(b.actual) || 0) + allocatedAmount } : b
          );
          await onUpdateProject({ ...targetProject, budgetItems: updatedBudgetItems }, { silent: true });
        }

        window.showToast?.(`Se asignaron ${moveQty} ${item.unit} (${formatCurrency(allocatedAmount)}) a la obra "${targetProject.name}"`, 'success');
      }

      // 3. If restocking ('in') and user checked log as cash expense -> record real expense in Caja & Chequera!
      if (type === 'in' && restockLogExpense && (parseFloat(restockCost) || 0) > 0 && typeof onLogTransaction === 'function') {
        const ch = (restockChequera || chequerasList[0] || 'Bancolombia Empresas').trim();
        await onLogTransaction({
          id: `tx_restock_${Date.now()}`,
          projectId: 'general',
          projectName: 'Inventario / Bodega',
          type: 'expense',
          category: 'materials',
          chequera: ch,
          account: ch,
          method: 'Transferencia',
          description: `Reabastecimiento Inventario: +${moveQty} ${item.unit} de ${item.name}${notes?.trim() ? ` (${notes.trim()})` : ''} [Chequera: ${ch}]`,
          amount: parseFloat(restockCost) || 0,
          date: newMovement.date,
          receiptBase64: null
        });
      }

      setMovementModal(null);
    } finally {
      setIsSaving(false);
    }
  };

  // Print Inventory Report
  const handlePrintInventory = () => {
    const w = window.open('', '_blank', 'width=980,height=720');
    if (!w) return;
    const rowsHtml = filteredItems
      .map((it) => {
        const val = (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0) || Number(it.totalPrice) || 0;
        const originTag =
          it.originType === 'surplus'
            ? `<br/><small style="color:#059669;">♻️ Sobrante de: ${it.sourceProjectName || 'Obra'}</small>`
            : it.originType === 'reservation'
            ? `<br/><small style="color:#7c3aed;">🏷️ Apartado (${it.withdrawnQuantity || 0} retirados / ${it.reservedQuantity || it.quantity} apartados · Abonado: ${formatCurrency(it.amountPaid)})</small>`
            : '';
        return `
          <tr>
            <td><strong>${it.code || '-'}</strong></td>
            <td>${it.name}${originTag}</td>
            <td>${it.quantity} ${it.unit}</td>
            <td style="text-align:right;">${formatCurrency(it.unitPrice)}</td>
            <td style="text-align:right;"><strong>${formatCurrency(val)}</strong></td>
            <td>${it.purchaseDate || '-'}<br/><small>${it.supplierName || '-'}</small></td>
            <td><strong>${it.currentLocation || '-'}</strong><br/><small>${it.locationAddress || ''}</small></td>
          </tr>
        `;
      })
      .join('');

    const totalSum = filteredItems.reduce((s, it) => s + ((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0) || (Number(it.quantity) > 0 ? Number(it.totalPrice) || 0 : 0)), 0);

    w.document.write(`
      <html>
        <head>
          <title>Reporte de Inventario, Apartados y Sobrantes - Habitech SAS</title>
          <style>
            body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; padding: 28px; }
            h1 { color: #FF6D00; margin: 0 0 6px; font-size: 22px; }
            p { color: #475569; margin: 0 0 18px; font-size: 13px; }
            table { width: 100%; border-collapse: collapse; font-size: 12px; }
            th, td { border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }
            th { background: #f1f5f9; font-weight: 700; }
            .summary { margin-top: 16px; text-align: right; font-size: 15px; }
            @media print { .no-print { display: none; } }
          </style>
        </head>
        <body>
          <h1>HABITECH SAS — Inventario, Apartados y Sobrantes de Obra</h1>
          <p>Fecha: ${new Date().toLocaleDateString('es-CO')} · Registros: ${filteredItems.length}</p>
          <table>
            <thead>
              <tr>
                <th>Código</th>
                <th>Artículo / Origen</th>
                <th>Disponible</th>
                <th>Precio Unit.</th>
                <th>Valor Disp.</th>
                <th>Fecha / Proveedor</th>
                <th>Ubicación Actual y Dirección</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div class="summary">Valor Total Disponible Filtrado: <strong>${formatCurrency(totalSum)}</strong></div>
          <div class="no-print" style="margin-top:20px; text-align:center;">
            <button onclick="window.print()" style="padding:10px 22px; background:#FF6D00; color:#fff; border:none; border-radius:8px; font-weight:700; cursor:pointer;">Imprimir / Guardar PDF</button>
          </div>
        </body>
      </html>
    `);
    w.document.close();
  };

  const resetFilters = () => {
    setSearchQuery('');
    setFilterCategory('all');
    setFilterStatus('all');
    setFilterLocation('all');
    setFilterSourceProject('all');
  };

  const openMovementForItem = (item, defaultType = 'out') => {
    const firstProj = projects[0] || null;
    const defaultQty = item.originType === 'reservation' ? Math.min(100, item.quantity || 1) : Math.min(1, item.quantity || 1);
    setMovementModal({
      item,
      type: defaultType,
      qty: defaultQty,
      targetLocation: firstProj ? `Obra: ${firstProj.name}` : (item.currentLocation || 'Bodega Principal'),
      targetAddress: firstProj ? (firstProj.location?.customAddress || firstProj.location?.address || '') : (item.locationAddress || ''),
      targetProjectId: defaultType === 'out' && firstProj ? firstProj.id : '',
      targetBudgetItemIdx: 0,
      chargeToProjectBudget: true,
      allocationValue: Math.round(defaultQty * (Number(item.unitPrice) || 0)),
      restockLogExpense: true,
      restockCost: Math.round(defaultQty * (Number(item.unitPrice) || 0)),
      restockChequera: chequerasList[0] || 'Bancolombia Empresas',
      custodian: item.custodian || '',
      date: new Date().toISOString().split('T')[0],
      notes: ''
    });
  };

  return (
    <div className="animate-fade-in" style={{ paddingBottom: '40px' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '15px', marginBottom: '22px' }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.7rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Package size={26} style={{ color: '#FF6D00' }} />
            Inventario, Apartados y Sobrantes
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '6px' }}>
            Compras (egreso automático en Caja), apartados en ladrilleras/proveedores, sobrantes de obra e inversión de materiales en cada obra sin duplicar caja.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" onClick={handlePrintInventory}>
            <Printer size={15} /> Imprimir
          </button>
          {canEdit && (
            <>
              <button
                className="btn btn-secondary"
                style={{ borderColor: 'rgba(139, 92, 246, 0.45)', color: '#a78bfa' }}
                onClick={() => openNewItemModal('reservation')}
              >
                <BookmarkCheck size={16} /> Nuevo Apartado
              </button>
              <button
                className="btn btn-secondary"
                style={{ borderColor: 'rgba(16, 185, 129, 0.45)', color: '#10b981' }}
                onClick={() => openNewItemModal('surplus')}
              >
                <Recycle size={16} /> Sobrante de Obra
              </button>
              <button className="btn btn-primary" onClick={() => openNewItemModal('purchase')}>
                <Plus size={16} /> Comprar Material
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPIs */}
      <div className="metrics-grid" style={{ marginBottom: '22px' }}>
        <div className="glass-panel metric-card">
          <div className="metric-info">
            <h3>Valor Disponible en Inventario</h3>
            <div className="metric-value" style={{ color: 'var(--primary-cyan)' }}>{formatCurrency(kpis.totalValue)}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
              {kpis.totalCount} registro(s) totales
            </div>
          </div>
          <div className="metric-icon blue"><DollarSign size={22} /></div>
        </div>

        <div className="glass-panel metric-card" style={{ border: '1px solid rgba(139, 92, 246, 0.35)' }}>
          <div className="metric-info">
            <h3>Apartados en Proveedores</h3>
            <div className="metric-value" style={{ color: '#a78bfa' }}>{formatCurrency(kpis.reservationPaid)}</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
              🏷️ {kpis.reservationCount} apartado(s) · Saldo: <strong style={{ color: kpis.reservationBalance > 0 ? 'var(--primary-orange)' : '#10b981' }}>{formatCurrency(kpis.reservationBalance)}</strong>
            </div>
          </div>
          <div className="metric-icon" style={{ background: 'rgba(139,92,246,0.16)', color: '#a78bfa' }}><BookmarkCheck size={22} /></div>
        </div>

        <div className="glass-panel metric-card" style={{ border: '1px solid rgba(16, 185, 129, 0.35)' }}>
          <div className="metric-info">
            <h3>Sobrantes de Obra Recuperados</h3>
            <div className="metric-value" style={{ color: '#10b981' }}>{formatCurrency(kpis.surplusValue)}</div>
            <div style={{ fontSize: '0.75rem', color: '#10b981', marginTop: '4px', fontWeight: 600 }}>
              ♻️ {kpis.surplusCount} registro(s) reutilizables
            </div>
          </div>
          <div className="metric-icon green"><Recycle size={22} /></div>
        </div>

        <div className="glass-panel metric-card">
          <div className="metric-info">
            <h3>Agotados / Retirados 100%</h3>
            <div className="metric-value" style={{ color: kpis.depletedCount > 0 ? 'var(--primary-orange)' : 'var(--text-muted)' }}>
              {kpis.depletedCount}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
              Sin stock disponible
            </div>
          </div>
          <div className="metric-icon orange"><AlertTriangle size={22} /></div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '18px', borderBottom: '1px solid var(--border-glass)', paddingBottom: '10px' }}>
        {[
          { id: 'all', label: `Todo (${inventoryItems.length})`, icon: <Package size={15} /> },
          { id: 'purchase', label: `Compras (${inventoryItems.filter((i) => i.originType === 'purchase').length})`, icon: <Store size={15} /> },
          { id: 'reservation', label: `Apartados / Ladrilleras (${kpis.reservationCount})`, icon: <BookmarkCheck size={15} /> },
          { id: 'surplus', label: `Sobrantes de Obra (${kpis.surplusCount})`, icon: <Recycle size={15} /> },
          { id: 'movements', label: `Historial e Inversiones (${allMovements.length})`, icon: <History size={15} /> }
        ].map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '10px',
                border: active ? '1px solid var(--primary-cyan)' : '1px solid transparent',
                background: active ? 'rgba(6, 182, 212, 0.14)' : 'transparent',
                color: active ? 'var(--primary-cyan)' : 'var(--text-secondary)',
                fontWeight: active ? 700 : 500,
                fontSize: '0.86rem',
                cursor: 'pointer'
              }}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Filters Toolbar */}
      {activeTab !== 'movements' && (
        <div className="glass-panel" style={{ padding: '14px 18px', marginBottom: '20px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <input
              type="text"
              className="form-control"
              style={{ paddingLeft: '34px' }}
              placeholder="Buscar material, ladrillera, proveedor, bodega u obra..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
          </div>

          <select className="form-control" style={{ width: 'auto', fontSize: '0.84rem' }} value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
            <option value="all">Todas las categorías</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.icon} {c.label}</option>
            ))}
          </select>

          <select className="form-control" style={{ width: 'auto', fontSize: '0.84rem' }} value={filterLocation} onChange={(e) => setFilterLocation(e.target.value)}>
            <option value="all">Todas las ubicaciones</option>
            {uniqueLocations.map((loc) => (
              <option key={loc} value={loc}>📍 {loc}</option>
            ))}
          </select>

          {(activeTab === 'surplus' || surplusProjects.length > 0) && (
            <select className="form-control" style={{ width: 'auto', maxWidth: '210px', fontSize: '0.84rem' }} value={filterSourceProject} onChange={(e) => setFilterSourceProject(e.target.value)}>
              <option value="all">Todas las obras (sobrante)</option>
              {surplusProjects.map((pName) => (
                <option key={pName} value={pName}>♻️ Obra: {pName}</option>
              ))}
            </select>
          )}

          <select className="form-control" style={{ width: 'auto', fontSize: '0.84rem' }} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="all">Todos los estados</option>
            <option value="available">Disponible / Por Retirar</option>
            <option value="in_use">En Uso / Obra</option>
            <option value="depleted">Agotado / Retirado</option>
            <option value="damaged">Dañado / Mant.</option>
          </select>

          <button className="btn btn-secondary" style={{ padding: '6px 10px', fontSize: '0.8rem' }} onClick={resetFilters}>
            <RotateCcw size={13} /> Limpiar
          </button>
        </div>
      )}

      {/* ITEMS GRID */}
      {activeTab !== 'movements' && (
        filteredItems.length === 0 ? (
          <div className="glass-panel" style={{ padding: '55px 20px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Package size={46} style={{ color: 'var(--text-muted)', marginBottom: '12px' }} />
            <h3 style={{ margin: '0 0 6px', color: 'var(--text-primary)' }}>
              {activeTab === 'reservation'
                ? 'No hay apartados en proveedores registrados'
                : activeTab === 'surplus'
                ? 'No hay sobrantes de obra registrados'
                : 'No hay artículos en el inventario'}
            </h3>
            <p style={{ fontSize: '0.88rem', marginBottom: '18px' }}>
              Registra compras de materiales (se descuentan como egreso de Caja), apartados en ladrilleras o sobrantes recuperados de tus obras.
            </p>
            {canEdit && (
              <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <button className="btn btn-primary" onClick={() => openNewItemModal('purchase')}>
                  <Plus size={15} /> Comprar Material
                </button>
                <button className="btn btn-secondary" style={{ color: '#a78bfa', borderColor: 'rgba(139,92,246,0.4)' }} onClick={() => openNewItemModal('reservation')}>
                  <BookmarkCheck size={15} /> Nuevo Apartado (Ladrillera)
                </button>
                <button className="btn btn-secondary" style={{ color: '#10b981', borderColor: 'rgba(16,185,129,0.4)' }} onClick={() => openNewItemModal('surplus')}>
                  <Recycle size={15} /> Sobrante de Obra
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid-3">
            {filteredItems.map((item) => {
              const cat = getCategoryInfo(item.category);
              const isSurplus = item.originType === 'surplus';
              const isReservation = item.originType === 'reservation';
              const totalVal = isReservation
                ? Number(item.totalPrice) || Math.round((Number(item.reservedQuantity) || Number(item.quantity) || 0) * (Number(item.unitPrice) || 0))
                : (Number(item.quantity) || 0) * (Number(item.unitPrice) || 0) || Number(item.totalPrice) || 0;

              const supplierBalance = isReservation ? Math.max(0, totalVal - (Number(item.amountPaid) || 0)) : 0;
              const reservedTotal = isReservation ? Math.max(Number(item.reservedQuantity) || 0, (Number(item.quantity) || 0) + (Number(item.withdrawnQuantity) || 0)) : 0;
              const withdrawnPct = reservedTotal > 0 ? Math.min(100, Math.round(((Number(item.withdrawnQuantity) || 0) / reservedTotal) * 100)) : 0;

              return (
                <div
                  key={item.id}
                  className="glass-panel glass-card"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px',
                    border: isReservation
                      ? '1px solid rgba(139, 92, 246, 0.38)'
                      : isSurplus
                      ? '1px solid rgba(16, 185, 129, 0.32)'
                      : '1px solid var(--border-glass)'
                  }}
                >
                  {item.photoBase64 && (
                    <div
                      style={{ height: '125px', borderRadius: '9px', overflow: 'hidden', border: '1px solid var(--border-glass)', cursor: 'pointer' }}
                      onClick={() => setDetailModalItem(item)}
                    >
                      <img src={item.photoBase64} alt={item.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    </div>
                  )}

                  {/* Top Badges */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                    {isReservation ? (
                      <span className="badge" style={{ background: 'rgba(139, 92, 246, 0.16)', color: '#a78bfa', border: '1px solid rgba(139, 92, 246, 0.38)' }}>
                        🏷️ Apartado Proveedor
                      </span>
                    ) : isSurplus ? (
                      <span className="badge" style={{ background: 'rgba(16, 185, 129, 0.14)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.35)' }}>
                        ♻️ Sobrante de Obra
                      </span>
                    ) : (
                      <span className="badge" style={{ background: 'rgba(255, 109, 0, 0.14)', color: '#FF6D00', border: '1px solid rgba(255, 109, 0, 0.3)' }}>
                        {cat.icon} {item.code || 'Compra'}
                      </span>
                    )}
                    {getStatusBadge(item.status, item.quantity, item.originType)}
                  </div>

                  {/* Title & Available Stock */}
                  <div>
                    <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', cursor: 'pointer' }} onClick={() => setDetailModalItem(item)}>
                      {item.name}
                    </h3>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>{cat.label}</span>
                      <strong style={{ fontSize: '0.96rem', color: 'var(--primary-cyan)' }}>
                        {item.quantity} {item.unit} {isReservation ? 'disp.' : ''}
                      </strong>
                    </div>
                  </div>

                  {/* Reservation (Apartado) Progress Block */}
                  {isReservation && (
                    <div style={{ padding: '10px', borderRadius: '9px', background: 'rgba(139, 92, 246, 0.08)', border: '1px solid rgba(139, 92, 246, 0.25)', fontSize: '0.79rem', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span>Retirados: <strong>{item.withdrawnQuantity || 0} / {reservedTotal} {item.unit}</strong></span>
                        <strong style={{ color: '#a78bfa' }}>{withdrawnPct}%</strong>
                      </div>
                      <div className="progress-bar-container" style={{ margin: 0, height: '6px' }}>
                        <div className="progress-bar-fill" style={{ width: `${withdrawnPct}%`, background: '#a78bfa' }} />
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '4px', borderTop: '1px dashed rgba(139,92,246,0.25)' }}>
                        <span>Abonado: <strong style={{ color: '#10b981' }}>{formatCurrency(item.amountPaid)}</strong></span>
                        <span>Saldo: <strong style={{ color: supplierBalance > 0 ? 'var(--primary-orange)' : '#10b981' }}>{formatCurrency(supplierBalance)}</strong></span>
                      </div>
                    </div>
                  )}

                  {/* Surplus Source Project Callout */}
                  {isSurplus && item.sourceProjectName && (
                    <div style={{ padding: '7px 10px', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.25)', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <HardHat size={14} style={{ color: '#10b981', flexShrink: 0 }} />
                      <span>Sobró de: <strong>{item.sourceProjectName}</strong></span>
                    </div>
                  )}

                  {/* Price & Supplier Info */}
                  <div style={{ padding: '10px', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-glass)', fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-secondary)' }}>Unit. / Total:</span>
                      <strong>
                        {formatCurrency(item.unitPrice)} <span style={{ color: 'var(--primary-teal)' }}>({formatCurrency(totalVal)})</span>
                      </strong>
                    </div>
                    {item.purchaseDate && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-secondary)' }}>
                        <Calendar size={12} /> <span>Fecha: <strong>{item.purchaseDate}</strong></span>
                      </div>
                    )}
                    {item.supplierName && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '5px', color: 'var(--text-secondary)' }}>
                        <Store size={12} /> <span>{isReservation ? 'Apartado en:' : 'Proveedor:'} <strong>{item.supplierName}</strong></span>
                      </div>
                    )}
                  </div>

                  {/* Current Location */}
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '5px' }}>
                      <MapPin size={13} style={{ color: '#FF6D00', flexShrink: 0, marginTop: '2px' }} />
                      <div>
                        <span><strong>Dónde está:</strong> {item.currentLocation || 'Sin ubicar'}</span>
                        {(item.locationAddress || item.supplierAddress) && (
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            Dir: {item.locationAddress || item.supplierAddress}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '8px', borderTop: '1px solid var(--border-glass)' }}>
                    <button
                      className="btn btn-secondary"
                      style={{ padding: '6px 9px', fontSize: '0.77rem' }}
                      onClick={() => setDetailModalItem(item)}
                      title="Ver detalle, pagos e historial"
                    >
                      <Eye size={13} /> Ver
                    </button>

                    {canEdit && isReservation && supplierBalance > 0 && (
                      <button
                        className="btn btn-secondary"
                        style={{ padding: '6px 9px', fontSize: '0.77rem', color: '#10b981', borderColor: 'rgba(16,185,129,0.4)' }}
                        onClick={() =>
                          setSupplierPayModal({
                            item,
                            amount: String(supplierBalance),
                            date: new Date().toISOString().split('T')[0],
                            method: 'Transferencia',
                            chequera: chequerasList[0] || 'Bancolombia Empresas',
                            notes: '',
                            receiptBase64: '',
                            logAsExpense: true
                          })
                        }
                      >
                        <Wallet size={13} /> Abonar
                      </button>
                    )}

                    {canEdit && (
                      <>
                        <button
                          className="btn btn-primary"
                          style={{ flex: 1, padding: '6px 9px', fontSize: '0.77rem' }}
                          onClick={() => openMovementForItem(item, 'out')}
                        >
                          {isReservation ? <><Truck size={13} /> Retirar / Obra</> : <><ArrowRightLeft size={13} /> Usar / Mover</>}
                        </button>
                        <button className="btn-icon" title="Editar" onClick={() => setItemModal(item)}>
                          <Edit3 size={14} />
                        </button>
                        {isAdmin && (
                          <button
                            className="btn-icon"
                            style={{ color: 'var(--primary-red)' }}
                            title="Eliminar"
                            onClick={async () => {
                              if (await window.confirmDialog(`¿Eliminar "${item.name}" del inventario?`)) {
                                await onDeleteItem(item.id);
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
        )
      )}

      {/* MOVEMENTS AUDIT TAB */}
      {activeTab === 'movements' && (
        <div className="glass-panel animate-fade-in" style={{ padding: '20px' }}>
          <h3 style={{ margin: '0 0 14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <History size={18} style={{ color: 'var(--primary-cyan)' }} />
            Historial Global de Compras, Apartados, Retiros e Inversiones en Obra ({allMovements.length})
          </h3>
          {allMovements.length === 0 ? (
            <div style={{ padding: '30px 0', textAlign: 'center', color: 'var(--text-secondary)' }}>
              Aún no hay movimientos registrados.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-glass)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                    <th style={{ padding: '9px 8px' }}>Fecha</th>
                    <th style={{ padding: '9px 8px' }}>Tipo</th>
                    <th style={{ padding: '9px 8px' }}>Artículo</th>
                    <th style={{ padding: '9px 8px' }}>Cantidad</th>
                    <th style={{ padding: '9px 8px' }}>Valor Invertido</th>
                    <th style={{ padding: '9px 8px' }}>Destino / Obra</th>
                    <th style={{ padding: '9px 8px' }}>Detalle</th>
                  </tr>
                </thead>
                <tbody>
                  {allMovements.map((mv, idx) => (
                    <tr key={`${mv.id}_${idx}`} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                      <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>{mv.date || '-'}</td>
                      <td style={{ padding: '10px 8px' }}>
                        {mv.type === 'in' || mv.type === 'surplus_in' || mv.type === 'reservation_in' ? (
                          <span className="badge" style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981' }}>
                            {mv.type === 'surplus_in' ? '♻️ Sobrante' : mv.type === 'reservation_in' ? '🏷️ Apartado' : '➕ Entrada'}
                          </span>
                        ) : mv.type === 'out' ? (
                          <span className="badge" style={{ background: 'rgba(244,63,94,0.15)', color: '#f43f5e' }}>
                            🏗️ Invertido / Retiro
                          </span>
                        ) : (
                          <span className="badge" style={{ background: 'rgba(6,182,212,0.15)', color: 'var(--primary-cyan)' }}>
                            🔄 Traslado
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', fontWeight: 600 }}>{mv.itemName}</td>
                      <td style={{ padding: '10px 8px', fontWeight: 700 }}>{mv.quantity} {mv.itemUnit}</td>
                      <td style={{ padding: '10px 8px', fontWeight: 700, color: mv.value > 0 ? 'var(--primary-orange)' : 'var(--text-muted)' }}>
                        {mv.value > 0 ? formatCurrency(mv.value) : '-'}
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <div>{mv.location || '-'}</div>
                        {mv.budgetItemName && <div style={{ fontSize: '0.74rem', color: 'var(--primary-cyan)' }}>Renglón: {mv.budgetItemName}</div>}
                      </td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-secondary)' }}>{mv.notes || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 1: CREATE / EDIT PURCHASE, RESERVATION (APARTADO) OR SURPLUS    */}
      {/* ===================================================================== */}
      {itemModal && (
        <div className="modal-overlay">
          <div className="modal-content" style={{ maxWidth: '750px' }}>
            <div className="modal-header">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                {itemModal.originType === 'reservation' ? (
                  <BookmarkCheck size={20} style={{ color: '#a78bfa' }} />
                ) : itemModal.originType === 'surplus' ? (
                  <Recycle size={20} style={{ color: '#10b981' }} />
                ) : (
                  <Package size={20} style={{ color: '#FF6D00' }} />
                )}
                {itemModal.id
                  ? 'Editar Registro de Inventario'
                  : itemModal.originType === 'reservation'
                  ? 'Registrar Apartado en Proveedor / Ladrillera'
                  : itemModal.originType === 'surplus'
                  ? 'Registrar Sobrante de Obra'
                  : 'Registrar Compra de Material / Herramienta'}
              </h3>
              <button className="btn-icon" onClick={() => setItemModal(null)}><X size={18} /></button>
            </div>

            <form onSubmit={handleSubmitItem}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '15px', maxHeight: '75vh', overflowY: 'auto' }}>
                {/* Origin Switch */}
                {!itemModal.id && (
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className={`btn ${itemModal.originType === 'purchase' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, fontSize: '0.82rem' }}
                      onClick={() => setItemModal((prev) => ({ ...prev, originType: 'purchase', logAsExpense: true, currentLocation: 'Bodega Principal' }))}
                    >
                      📦 Compra Directa
                    </button>
                    <button
                      type="button"
                      className={`btn ${itemModal.originType === 'reservation' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, fontSize: '0.82rem', background: itemModal.originType === 'reservation' ? '#7c3aed' : undefined }}
                      onClick={() => setItemModal((prev) => ({ ...prev, originType: 'reservation', logAsExpense: true, currentLocation: 'En Proveedor / Ladrillera (Apartado)' }))}
                    >
                      🏷️ Apartado (Ladrillera / Proveedor)
                    </button>
                    <button
                      type="button"
                      className={`btn ${itemModal.originType === 'surplus' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, fontSize: '0.82rem', background: itemModal.originType === 'surplus' ? '#059669' : undefined }}
                      onClick={() => setItemModal((prev) => ({ ...prev, originType: 'surplus', logAsExpense: false, currentLocation: 'Bodega Principal' }))}
                    >
                      ♻️ Sobrante de Obra
                    </button>
                  </div>
                )}

                {/* Surplus Source Project */}
                {itemModal.originType === 'surplus' && (
                  <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                    <h4 style={{ margin: '0 0 8px', fontSize: '0.88rem', color: '#10b981', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <HardHat size={15} /> ¿De qué obra sobró este material?
                    </h4>
                    <div className="form-row">
                      <div className="form-group">
                        <label>Seleccionar Obra Registrada</label>
                        <select
                          className="form-control"
                          value={itemModal.sourceProjectId || ''}
                          onChange={(e) => {
                            const pid = e.target.value;
                            const proj = projects.find((p) => String(p.id) === String(pid));
                            setItemModal((prev) => ({
                              ...prev,
                              sourceProjectId: pid,
                              sourceProjectName: proj ? proj.name : prev.sourceProjectName
                            }));
                          }}
                        >
                          <option value="">-- Otra obra / escribir nombre --</option>
                          {projects.map((p) => (
                            <option key={p.id} value={p.id}>{p.name} ({p.clientName})</option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group">
                        <label>Nombre de la Obra de Origen *</label>
                        <input
                          type="text"
                          className="form-control"
                          placeholder="Ej: Casa Campestre El Retiro"
                          value={itemModal.sourceProjectName}
                          onChange={(e) => setItemModal((prev) => ({ ...prev, sourceProjectName: e.target.value }))}
                          required
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* Reservation Explanation Banner */}
                {itemModal.originType === 'reservation' && (
                  <div style={{ padding: '10px 14px', borderRadius: '10px', background: 'rgba(139, 92, 246, 0.1)', border: '1px solid rgba(139, 92, 246, 0.3)', fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                    🏷️ <strong>Modo Apartado:</strong> Registra cuánto dinero abonas a la ladrillera o proveedor y cuántos bloques/materiales te guardan. El abono sale automáticamente de tu Chequera como egreso, y luego vas retirando bloques hacia cada obra sin duplicar gastos de caja.
                  </div>
                )}

                {/* Basic Item Data */}
                <div className="form-row">
                  <div className="form-group" style={{ flex: 2 }}>
                    <label>Material / Artículo *</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder={itemModal.originType === 'reservation' ? 'Ej: Bloque #4 estructural / Ladrillo farol' : 'Ej: Cemento Argos 50kg / Taladro Bosch'}
                      value={itemModal.name}
                      onChange={(e) => setItemModal((prev) => ({ ...prev, name: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label>Código / Ref.</label>
                    <input
                      type="text"
                      className="form-control"
                      value={itemModal.code}
                      onChange={(e) => setItemModal((prev) => ({ ...prev, code: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Categoría</label>
                    <select className="form-control" value={itemModal.category} onChange={(e) => setItemModal((prev) => ({ ...prev, category: e.target.value }))}>
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>{c.icon} {c.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>{itemModal.originType === 'reservation' ? 'Cantidad Apartada *' : 'Cantidad *'}</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className="form-control"
                      value={itemModal.quantity}
                      onChange={(e) => {
                        const qty = e.target.value;
                        setItemModal((prev) => ({
                          ...prev,
                          quantity: qty,
                          totalPrice: prev.unitPrice ? Math.round((parseFloat(qty) || 0) * (parseFloat(prev.unitPrice) || 0)) : prev.totalPrice
                        }));
                      }}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Unidad</label>
                    <select className="form-control" value={itemModal.unit} onChange={(e) => setItemModal((prev) => ({ ...prev, unit: e.target.value }))}>
                      {UNITS.map((u) => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Price, Abono & Supplier */}
                <div style={{ borderTop: '1px solid var(--border-glass)', paddingTop: '12px' }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem', color: 'var(--primary-cyan)' }}>
                    {itemModal.originType === 'reservation'
                      ? 'Precio Pactado, Abono y Proveedor / Ladrillera'
                      : 'Precio, Fecha y Proveedor'}
                  </h4>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Precio Unitario (COP)</label>
                      <input
                        type="number"
                        min="0"
                        className="form-control"
                        placeholder="Ej: 1200"
                        value={itemModal.unitPrice}
                        onChange={(e) => {
                          const up = e.target.value;
                          const calcTotal = Math.round((parseFloat(itemModal.quantity) || 0) * (parseFloat(up) || 0));
                          setItemModal((prev) => ({
                            ...prev,
                            unitPrice: up,
                            totalPrice: calcTotal,
                            amountPaid: prev.originType === 'reservation' && !prev.amountPaid ? calcTotal : prev.amountPaid
                          }));
                        }}
                      />
                    </div>
                    <div className="form-group">
                      <label>{itemModal.originType === 'reservation' ? 'Valor Total del Apartado (COP)' : 'Valor Total Compra (COP)'}</label>
                      <input
                        type="number"
                        min="0"
                        className="form-control"
                        value={itemModal.totalPrice}
                        onChange={(e) => {
                          const tot = e.target.value;
                          const q = parseFloat(itemModal.quantity) || 0;
                          setItemModal((prev) => ({
                            ...prev,
                            totalPrice: tot,
                            unitPrice: q > 0 && tot ? Math.round((parseFloat(tot) || 0) / q) : prev.unitPrice
                          }));
                        }}
                      />
                    </div>
                    <div className="form-group">
                      <label>{itemModal.originType === 'surplus' ? 'Fecha Recuperación' : itemModal.originType === 'reservation' ? 'Fecha Apartado' : 'Fecha Compra'}</label>
                      <input
                        type="date"
                        className="form-control"
                        value={itemModal.purchaseDate}
                        onChange={(e) => setItemModal((prev) => ({ ...prev, purchaseDate: e.target.value }))}
                      />
                    </div>
                  </div>

                  {/* Reservation initial abono */}
                  {itemModal.originType === 'reservation' && !itemModal.id && (
                    <div className="form-row" style={{ marginTop: '8px' }}>
                      <div className="form-group">
                        <label>Abono Inicial Pagado Hoy (COP) *</label>
                        <input
                          type="number"
                          min="0"
                          className="form-control"
                          placeholder="Cuánto abonas hoy a la ladrillera"
                          value={itemModal.amountPaid}
                          onChange={(e) => setItemModal((prev) => ({ ...prev, amountPaid: e.target.value }))}
                          required
                        />
                      </div>
                      <div className="form-group" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Saldo pendiente al proveedor:</div>
                        <strong style={{ fontSize: '1.05rem', color: 'var(--primary-orange)' }}>
                          {formatCurrency(Math.max(0, (parseFloat(itemModal.totalPrice) || 0) - (parseFloat(itemModal.amountPaid) || 0)))}
                        </strong>
                      </div>
                    </div>
                  )}

                  {/* Auto Cash Expense Option (for new Purchase or new Reservation) */}
                  {!itemModal.id && itemModal.originType !== 'surplus' && (
                    <div style={{ marginTop: '10px', padding: '12px', borderRadius: '10px', background: 'rgba(244, 63, 94, 0.06)', border: '1px solid rgba(244, 63, 94, 0.25)' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '0.86rem' }}>
                        <input
                          type="checkbox"
                          checked={!!itemModal.logAsExpense}
                          onChange={(e) => setItemModal((prev) => ({ ...prev, logAsExpense: e.target.checked }))}
                        />
                        {itemModal.originType === 'reservation'
                          ? 'Descontar este abono como Egreso automático en Libro de Caja y Chequera'
                          : 'Descontar esta compra como Egreso automático en Libro de Caja y Chequera'}
                      </label>

                      {itemModal.logAsExpense && (
                        <div className="form-row" style={{ marginTop: '10px' }}>
                          <div className="form-group">
                            <label>Chequera / Caja de donde sale el dinero</label>
                            {showNewChequeraInput ? (
                              <div style={{ display: 'flex', gap: '6px' }}>
                                <input
                                  type="text"
                                  className="form-control"
                                  placeholder="Nueva chequera..."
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
                                      setItemModal((prev) => ({ ...prev, chequera: newChequeraName.trim() }));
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
                                value={itemModal.chequera || ''}
                                onChange={(e) => {
                                  if (e.target.value === '__new__') setShowNewChequeraInput(true);
                                  else setItemModal((prev) => ({ ...prev, chequera: e.target.value }));
                                }}
                              >
                                {chequerasList.map((ch) => (
                                  <option key={ch} value={ch}>🏦 {ch}</option>
                                ))}
                                <option value="__new__">➕ Agregar nueva chequera / caja...</option>
                              </select>
                            )}
                          </div>
                          <div className="form-group">
                            <label>Método de Pago</label>
                            <select
                              className="form-control"
                              value={itemModal.paymentMethod || 'Transferencia'}
                              onChange={(e) => setItemModal((prev) => ({ ...prev, paymentMethod: e.target.value }))}
                            >
                              <option value="Transferencia">Transferencia</option>
                              <option value="Efectivo">Efectivo</option>
                              <option value="Consignación">Consignación</option>
                              <option value="Cheque">Cheque</option>
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Quick Pick Supplier */}
                  {contacts.length > 0 && (
                    <div className="form-group" style={{ marginTop: '10px' }}>
                      <label>Elegir Proveedor / Ladrillera del Directorio (Autocompleta)</label>
                      <select
                        className="form-control"
                        defaultValue=""
                        onChange={(e) => {
                          const c = contacts.find((ct) => String(ct.id) === String(e.target.value));
                          if (c) {
                            const fullAddr = [c.address, c.city].filter(Boolean).join(', ');
                            setItemModal((prev) => ({
                              ...prev,
                              supplierName: c.name || prev.supplierName,
                              supplierPhone: c.phone || prev.supplierPhone,
                              supplierAddress: fullAddr || prev.supplierAddress,
                              currentLocation: prev.originType === 'reservation' ? `Apartado en: ${c.name}` : prev.currentLocation,
                              locationAddress: prev.originType === 'reservation' ? fullAddr : prev.locationAddress
                            }));
                          }
                        }}
                      >
                        <option value="">-- Seleccionar proveedor guardado o escribir abajo --</option>
                        {contacts.map((c) => (
                          <option key={c.id} value={c.id}>{c.name} {c.phone ? `(${c.phone})` : ''}</option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="form-row" style={{ marginTop: '8px' }}>
                    <div className="form-group">
                      <label>{itemModal.originType === 'reservation' ? 'Ladrillera / Proveedor del Apartado *' : 'A quién se compró (Proveedor)'}</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder={itemModal.originType === 'reservation' ? 'Ej: Ladrillera San José' : 'Ej: Ferretería Central'}
                        value={itemModal.supplierName}
                        onChange={(e) => setItemModal((prev) => ({ ...prev, supplierName: e.target.value }))}
                        required={itemModal.originType === 'reservation'}
                      />
                    </div>
                    <div className="form-group">
                      <label>Teléfono Proveedor</label>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Ej: 300 123 4567"
                        value={itemModal.supplierPhone}
                        onChange={(e) => setItemModal((prev) => ({ ...prev, supplierPhone: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="form-group" style={{ marginTop: '8px' }}>
                    <label>Dirección del Proveedor / Ladrillera</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Dirección donde se compró o donde se retira el apartado"
                      value={itemModal.supplierAddress}
                      onChange={(e) => setItemModal((prev) => ({ ...prev, supplierAddress: e.target.value }))}
                    />
                  </div>
                </div>

                {/* Current Location */}
                <div style={{ borderTop: '1px solid var(--border-glass)', paddingTop: '12px' }}>
                  <h4 style={{ margin: '0 0 10px', fontSize: '0.9rem', color: '#FF6D00' }}>
                    Ubicación Actual (¿En dónde está guardado?)
                  </h4>
                  <div className="form-row">
                    <div className="form-group">
                      <label>Lugar / Bodega / Ladrillera Actual *</label>
                      <input
                        type="text"
                        className="form-control"
                        list="habitech-locations-list"
                        value={itemModal.currentLocation}
                        onChange={(e) => setItemModal((prev) => ({ ...prev, currentLocation: e.target.value }))}
                        required
                      />
                      <datalist id="habitech-locations-list">
                        <option value="Bodega Principal" />
                        <option value="En Proveedor / Ladrillera (Apartado)" />
                        <option value="Oficina Habitech" />
                        <option value="Vehículo / Camioneta" />
                        {projects.map((p) => (
                          <option key={p.id} value={`Obra: ${p.name}`} />
                        ))}
                      </datalist>
                    </div>
                    <div className="form-group">
                      <label>Responsable Actual</label>
                      <input
                        type="text"
                        className="form-control"
                        list="habitech-custodians-list"
                        placeholder="Quién lo gestiona"
                        value={itemModal.custodian}
                        onChange={(e) => setItemModal((prev) => ({ ...prev, custodian: e.target.value }))}
                      />
                      <datalist id="habitech-custodians-list">
                        {personnel.map((p) => (
                          <option key={p.id} value={p.name} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                  <div className="form-group" style={{ marginTop: '8px' }}>
                    <label>Dirección Exacta donde se encuentra</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Dirección física de bodega, obra o ladrillera"
                      value={itemModal.locationAddress}
                      onChange={(e) => setItemModal((prev) => ({ ...prev, locationAddress: e.target.value }))}
                    />
                  </div>
                </div>

                {/* Photo & Notes */}
                <div className="form-row">
                  <div className="form-group">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <ImageIcon size={14} /> Foto / Comprobante (Opcional)
                    </label>
                    <input
                      type="file"
                      className="form-control"
                      accept="image/*"
                      onChange={(e) => handlePhotoUpload(e.target.files?.[0], (b64) => setItemModal((prev) => ({ ...prev, photoBase64: b64 })))}
                    />
                    {itemModal.photoBase64 && (
                      <div style={{ position: 'relative', marginTop: '8px', height: '85px', width: '125px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-glass)' }}>
                        <img src={itemModal.photoBase64} alt="Previa" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        <button
                          type="button"
                          onClick={() => setItemModal((prev) => ({ ...prev, photoBase64: '' }))}
                          style={{ position: 'absolute', top: '3px', right: '3px', background: 'rgba(244,63,94,0.9)', color: '#fff', border: 'none', borderRadius: '50%', width: '20px', height: '20px', cursor: 'pointer', fontSize: '10px' }}
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="form-group">
                    <label>Observaciones / Notas</label>
                    <textarea
                      rows="3"
                      className="form-control"
                      placeholder="Condiciones del apartado, factura #, plazo de retiro, marca..."
                      value={itemModal.notes}
                      onChange={(e) => setItemModal((prev) => ({ ...prev, notes: e.target.value }))}
                    />
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setItemModal(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Guardando...' : 'Guardar Registro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: MOVEMENT / WITHDRAW FROM APARTADO / INVEST IN PROJECT        */}
      {/* ===================================================================== */}
      {movementModal && (() => {
        const selectedProj = movementModal.targetProjectId
          ? projects.find((p) => String(p.id) === String(movementModal.targetProjectId))
          : null;
        const projBudgetItems = selectedProj?.budgetItems || [];
        const isReservation = movementModal.item.originType === 'reservation';

        return (
          <div className="modal-overlay" style={{ zIndex: 1300 }}>
            <div className="modal-content" style={{ maxWidth: '580px' }}>
              <div className="modal-header">
                <div>
                  <h3 style={{ margin: 0 }}>
                    {isReservation ? 'Retirar de Apartado / Invertir en Obra' : 'Usar en Obra / Mover Stock'}
                  </h3>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    {movementModal.item.name} · Disponible: <strong>{movementModal.item.quantity} {movementModal.item.unit}</strong> ({formatCurrency(movementModal.item.unitPrice)} c/u)
                  </span>
                </div>
                <button className="btn-icon" onClick={() => setMovementModal(null)}><X size={18} /></button>
              </div>
              <form onSubmit={handleSubmitMovement}>
                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px', maxHeight: '74vh', overflowY: 'auto' }}>
                  {/* Action Type Switch */}
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      type="button"
                      className={`btn ${movementModal.type === 'out' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, fontSize: '0.8rem', padding: '8px' }}
                      onClick={() => setMovementModal((m) => ({ ...m, type: 'out' }))}
                    >
                      {isReservation ? '🚚 Retirar para Obra (-)' : '🏗️ Usar en Obra (-)'}
                    </button>
                    <button
                      type="button"
                      className={`btn ${movementModal.type === 'transfer' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, fontSize: '0.8rem', padding: '8px' }}
                      onClick={() => setMovementModal((m) => ({ ...m, type: 'transfer' }))}
                    >
                      🔄 Trasladar Lugar
                    </button>
                    <button
                      type="button"
                      className={`btn ${movementModal.type === 'in' ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ flex: 1, fontSize: '0.8rem', padding: '8px' }}
                      onClick={() => setMovementModal((m) => ({ ...m, type: 'in' }))}
                    >
                      ➕ Ingresar Más (+)
                    </button>
                  </div>

                  <div className="form-row">
                    {movementModal.type !== 'transfer' && (
                      <div className="form-group">
                        <label>Cantidad ({movementModal.item.unit}) *</label>
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          className="form-control"
                          value={movementModal.qty}
                          onChange={(e) => {
                            const val = e.target.value;
                            const calc = Math.round((parseFloat(val) || 0) * (Number(movementModal.item.unitPrice) || 0));
                            setMovementModal((m) => ({ ...m, qty: val, allocationValue: calc, restockCost: calc }));
                          }}
                          required
                        />
                      </div>
                    )}
                    <div className="form-group">
                      <label>Fecha</label>
                      <input
                        type="date"
                        className="form-control"
                        value={movementModal.date}
                        onChange={(e) => setMovementModal((m) => ({ ...m, date: e.target.value }))}
                        required
                      />
                    </div>
                  </div>

                  {/* Destination Project Selection */}
                  {movementModal.type !== 'in' && (
                    <div className="form-group">
                      <label>Obra Destino (donde se invierte o traslada el material)</label>
                      <select
                        className="form-control"
                        value={movementModal.targetProjectId}
                        onChange={(e) => {
                          const pid = e.target.value;
                          const proj = projects.find((p) => String(p.id) === String(pid));
                          setMovementModal((m) => ({
                            ...m,
                            targetProjectId: pid,
                            targetBudgetItemIdx: 0,
                            targetLocation: proj ? `Obra: ${proj.name}` : m.targetLocation,
                            targetAddress: proj ? (proj.location?.customAddress || proj.location?.address || m.targetAddress) : m.targetAddress
                          }));
                        }}
                      >
                        <option value="">-- Ninguna obra (solo bodega / otro destino) --</option>
                        {projects.map((p) => (
                          <option key={p.id} value={p.id}>🏗️ Obra: {p.name} ({p.clientName})</option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Project Budget Allocation Panel when sending materials to a Project */}
                  {movementModal.type === 'out' && selectedProj && (
                    <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(6, 182, 212, 0.08)', border: '1px solid rgba(6, 182, 212, 0.3)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '0.85rem', color: 'var(--primary-cyan)' }}>
                        <input
                          type="checkbox"
                          checked={!!movementModal.chargeToProjectBudget}
                          onChange={(e) => setMovementModal((m) => ({ ...m, chargeToProjectBudget: e.target.checked }))}
                        />
                        Registrar inversión de estos materiales en "{selectedProj.name}"
                      </label>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                        Se carga al presupuesto y costos de la obra para que el gasto quede reflejado allí, <strong>sin volver a descontar dinero de tus chequeras</strong> (el pago ya salió al comprar o apartar).
                      </div>

                      {movementModal.chargeToProjectBudget && (
                        <div className="form-row">
                          {projBudgetItems.length > 0 && (
                            <div className="form-group">
                              <label>Renglón Presupuestario de la Obra</label>
                              <select
                                className="form-control"
                                value={movementModal.targetBudgetItemIdx}
                                onChange={(e) => setMovementModal((m) => ({ ...m, targetBudgetItemIdx: Number(e.target.value) }))}
                              >
                                {projBudgetItems.map((b, idx) => (
                                  <option key={b.id || idx} value={idx}>{b.name}</option>
                                ))}
                              </select>
                            </div>
                          )}
                          <div className="form-group">
                            <label>Valor Invertido en Obra (COP)</label>
                            <input
                              type="number"
                              min="0"
                              className="form-control"
                              value={movementModal.allocationValue}
                              onChange={(e) => setMovementModal((m) => ({ ...m, allocationValue: e.target.value }))}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Restock Cash Expense Panel */}
                  {movementModal.type === 'in' && (
                    <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(244, 63, 94, 0.06)', border: '1px solid rgba(244, 63, 94, 0.25)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontWeight: 600, fontSize: '0.84rem' }}>
                        <input
                          type="checkbox"
                          checked={!!movementModal.restockLogExpense}
                          onChange={(e) => setMovementModal((m) => ({ ...m, restockLogExpense: e.target.checked }))}
                        />
                        Descontar este ingreso como Egreso en Libro de Caja y Chequera
                      </label>
                      {movementModal.restockLogExpense && (
                        <div className="form-row">
                          <div className="form-group">
                            <label>Monto Pagado (COP)</label>
                            <input
                              type="number"
                              min="0"
                              className="form-control"
                              value={movementModal.restockCost}
                              onChange={(e) => setMovementModal((m) => ({ ...m, restockCost: e.target.value }))}
                            />
                          </div>
                          <div className="form-group">
                            <label>Chequera / Caja</label>
                            <select
                              className="form-control"
                              value={movementModal.restockChequera}
                              onChange={(e) => setMovementModal((m) => ({ ...m, restockChequera: e.target.value }))}
                            >
                              {chequerasList.map((ch) => (
                                <option key={ch} value={ch}>🏦 {ch}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="form-row">
                    <div className="form-group">
                      <label>Ubicación / Destino</label>
                      <input
                        type="text"
                        className="form-control"
                        value={movementModal.targetLocation}
                        onChange={(e) => setMovementModal((m) => ({ ...m, targetLocation: e.target.value }))}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>Responsable / Conductor</label>
                      <input
                        type="text"
                        className="form-control"
                        value={movementModal.custodian}
                        onChange={(e) => setMovementModal((m) => ({ ...m, custodian: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Dirección Exacta</label>
                    <input
                      type="text"
                      className="form-control"
                      value={movementModal.targetAddress}
                      onChange={(e) => setMovementModal((m) => ({ ...m, targetAddress: e.target.value }))}
                    />
                  </div>

                  <div className="form-group">
                    <label>Nota / Remisión</label>
                    <input
                      type="text"
                      className="form-control"
                      placeholder="Ej: Remisión #204 - Viaje de bloques para muros piso 1"
                      value={movementModal.notes}
                      onChange={(e) => setMovementModal((m) => ({ ...m, notes: e.target.value }))}
                    />
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" onClick={() => setMovementModal(null)}>Cancelar</button>
                  <button type="submit" className="btn btn-primary" disabled={isSaving}>
                    {isSaving ? 'Guardando...' : 'Confirmar Movimiento'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* ===================================================================== */}
      {/* MODAL 3: REGISTER ABONO TO SUPPLIER FOR AN APARTADO                   */}
      {/* ===================================================================== */}
      {supplierPayModal && (
        <div className="modal-overlay" style={{ zIndex: 1320 }}>
          <div className="modal-content" style={{ maxWidth: '520px' }}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>Abonar a Proveedor / Ladrillera</h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {supplierPayModal.item.supplierName} · {supplierPayModal.item.name}
                </span>
              </div>
              <button className="btn-icon" onClick={() => setSupplierPayModal(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmitSupplierPayment}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div className="form-row">
                  <div className="form-group">
                    <label>Monto del Abono (COP) *</label>
                    <input
                      type="number"
                      min="1"
                      className="form-control"
                      value={supplierPayModal.amount}
                      onChange={(e) => setSupplierPayModal((p) => ({ ...p, amount: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group">
                    <label>Fecha del Pago *</label>
                    <input
                      type="date"
                      className="form-control"
                      value={supplierPayModal.date}
                      onChange={(e) => setSupplierPayModal((p) => ({ ...p, date: e.target.value }))}
                      required
                    />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Chequera / Caja *</label>
                    <select
                      className="form-control"
                      value={supplierPayModal.chequera}
                      onChange={(e) => setSupplierPayModal((p) => ({ ...p, chequera: e.target.value }))}
                    >
                      {chequerasList.map((ch) => (
                        <option key={ch} value={ch}>🏦 {ch}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Método de Pago</label>
                    <select
                      className="form-control"
                      value={supplierPayModal.method}
                      onChange={(e) => setSupplierPayModal((p) => ({ ...p, method: e.target.value }))}
                    >
                      <option value="Transferencia">Transferencia</option>
                      <option value="Efectivo">Efectivo</option>
                      <option value="Consignación">Consignación</option>
                      <option value="Cheque">Cheque</option>
                    </select>
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', fontWeight: 600, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={!!supplierPayModal.logAsExpense}
                    onChange={(e) => setSupplierPayModal((p) => ({ ...p, logAsExpense: e.target.checked }))}
                  />
                  Descontar automáticamente como Egreso en Libro de Caja y Chequera
                </label>

                <div className="form-group">
                  <label>Comprobante (Opcional)</label>
                  <input
                    type="file"
                    className="form-control"
                    accept="image/*,application/pdf"
                    onChange={(e) => handlePhotoUpload(e.target.files?.[0], (b64) => setSupplierPayModal((p) => ({ ...p, receiptBase64: b64 })))}
                  />
                </div>

                <div className="form-group">
                  <label>Nota / Referencia</label>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Ej: Segundo abono ladrillera ref #882"
                    value={supplierPayModal.notes}
                    onChange={(e) => setSupplierPayModal((p) => ({ ...p, notes: e.target.value }))}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setSupplierPayModal(null)}>Cancelar</button>
                <button type="submit" className="btn btn-primary" disabled={isSaving}>
                  {isSaving ? 'Guardando...' : 'Registrar Abono y Descontar de Caja'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: ITEM FULL DETAIL, SUPPLIER PAYMENTS & MOVEMENT HISTORY       */}
      {/* ===================================================================== */}
      {detailModalItem && (
        <div className="modal-overlay" style={{ zIndex: 1350 }} onClick={() => setDetailModalItem(null)}>
          <div className="modal-content" style={{ maxWidth: '720px' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0 }}>{detailModalItem.name}</h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {detailModalItem.code} · {getCategoryInfo(detailModalItem.category).label} · {getConditionLabel(detailModalItem.condition)}
                </span>
              </div>
              <button className="btn-icon" onClick={() => setDetailModalItem(null)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxHeight: '75vh', overflowY: 'auto' }}>
              {detailModalItem.photoBase64 && (
                <div style={{ textAlign: 'center' }}>
                  <img
                    src={detailModalItem.photoBase64}
                    alt={detailModalItem.name}
                    style={{ maxWidth: '100%', maxHeight: '240px', borderRadius: '10px', objectFit: 'contain', border: '1px solid var(--border-glass)' }}
                  />
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', padding: '14px', borderRadius: '10px', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-glass)', fontSize: '0.85rem' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Disponible Actual</div>
                  <div style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--primary-cyan)' }}>{detailModalItem.quantity} {detailModalItem.unit}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Precio Unitario</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{formatCurrency(detailModalItem.unitPrice)}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Valor Total</div>
                  <div style={{ fontSize: '1.08rem', fontWeight: 800, color: 'var(--primary-teal)' }}>{formatCurrency(detailModalItem.totalPrice)}</div>
                </div>
                {detailModalItem.originType === 'reservation' && (
                  <div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Abonado / Saldo</div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#10b981' }}>
                      {formatCurrency(detailModalItem.amountPaid)} / <span style={{ color: 'var(--primary-orange)' }}>{formatCurrency(Math.max(0, (detailModalItem.totalPrice || 0) - (detailModalItem.amountPaid || 0)))}</span>
                    </div>
                  </div>
                )}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '14px', fontSize: '0.84rem' }}>
                <div style={{ padding: '12px', borderRadius: '10px', border: '1px solid var(--border-glass)' }}>
                  <div style={{ fontWeight: 700, color: 'var(--primary-cyan)', marginBottom: '6px' }}>Origen y Proveedor</div>
                  <div>
                    <strong>Tipo:</strong>{' '}
                    {detailModalItem.originType === 'reservation'
                      ? '🏷️ Apartado en Proveedor'
                      : detailModalItem.originType === 'surplus'
                      ? '♻️ Sobrante de Obra'
                      : '📦 Compra Directa'}
                  </div>
                  {detailModalItem.sourceProjectName && <div><strong>Sobró de Obra:</strong> {detailModalItem.sourceProjectName}</div>}
                  <div><strong>Fecha:</strong> {detailModalItem.purchaseDate || '-'}</div>
                  <div><strong>Proveedor:</strong> {detailModalItem.supplierName || '-'}</div>
                  {detailModalItem.supplierPhone && <div><strong>Teléfono:</strong> {detailModalItem.supplierPhone}</div>}
                  {detailModalItem.supplierAddress && <div><strong>Dirección:</strong> {detailModalItem.supplierAddress}</div>}
                </div>

                <div style={{ padding: '12px', borderRadius: '10px', border: '1px solid var(--border-glass)' }}>
                  <div style={{ fontWeight: 700, color: '#FF6D00', marginBottom: '6px' }}>Ubicación Actual</div>
                  <div><strong>En dónde está:</strong> {detailModalItem.currentLocation || '-'}</div>
                  <div><strong>Dirección exacta:</strong> {detailModalItem.locationAddress || '-'}</div>
                  <div><strong>Responsable:</strong> {detailModalItem.custodian || '-'}</div>
                  <div style={{ marginTop: '6px' }}>{getStatusBadge(detailModalItem.status, detailModalItem.quantity, detailModalItem.originType)}</div>
                </div>
              </div>

              {/* Supplier Payments History (for Apartados) */}
              {detailModalItem.originType === 'reservation' && (detailModalItem.supplierPayments || []).length > 0 && (
                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: '0.92rem', color: '#a78bfa' }}>
                    Abonos Realizados al Proveedor ({detailModalItem.supplierPayments.length})
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {detailModalItem.supplierPayments.map((sp, i) => (
                      <div key={sp.id || i} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(139,92,246,0.25)', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <div>
                          <strong>{sp.date}</strong> · {sp.method} · <span style={{ color: '#60a5fa' }}>{sp.chequera}</span>
                          {sp.notes && <div style={{ color: 'var(--text-secondary)', fontSize: '0.76rem' }}>{sp.notes}</div>}
                        </div>
                        <strong style={{ color: '#10b981' }}>{formatCurrency(sp.amount)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h4 style={{ margin: '0 0 8px', fontSize: '0.92rem' }}>Historial de Retiros, Traslados e Inversiones ({(detailModalItem.movements || []).length})</h4>
                {(detailModalItem.movements || []).length === 0 ? (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Sin movimientos registrados.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {(detailModalItem.movements || []).map((mv, i) => (
                      <div key={mv.id || i} style={{ padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border-glass)', fontSize: '0.8rem', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                        <div>
                          <strong>{mv.date}</strong> · {mv.notes}
                          {mv.location && <div style={{ color: 'var(--text-secondary)', fontSize: '0.76rem' }}>📍 {mv.location} {mv.address ? `(${mv.address})` : ''}</div>}
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 700, color: mv.type === 'out' ? '#f43f5e' : '#10b981' }}>
                            {mv.type === 'out' ? '-' : mv.type === 'transfer' ? '⇄ ' : '+'}{mv.quantity} {detailModalItem.unit}
                          </div>
                          {mv.value > 0 && <div style={{ fontSize: '0.74rem', color: 'var(--primary-orange)' }}>{formatCurrency(mv.value)}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-secondary" onClick={() => setDetailModalItem(null)}>Cerrar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
