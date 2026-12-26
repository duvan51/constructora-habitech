import React, { useState, useEffect, useRef } from 'react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import ProjectCard from './components/ProjectCard';
import ProjectDetail from './components/ProjectDetail';
import ProjectForm from './components/ProjectForm';
import Ledger from './components/Ledger';
import Login from './components/Login';
import LockScreen from './components/LockScreen';
import UserManagement from './components/UserManagement';
import ApiSettings from './components/ApiSettings';
import ProjectManagement from './components/ProjectManagement';
import QuoteCalculator from './components/QuoteCalculator';
import RetefuenteCalculator from './components/RetefuenteCalculator';
import PersonnelManagement from './components/PersonnelManagement';
import TotalAdjustments from './components/TotalAdjustments';
import FloatingProjectSwitcher from './components/FloatingProjectSwitcher';
import Agenda from './components/Agenda';
import ChequerasManager from './components/ChequerasManager';
import RealEstateManager from './components/RealEstateManager';
import InventoryManager from './components/InventoryManager';
import { 
  seedMockData, 
  getAll, 
  saveItem, 
  deleteItem,
  getUsers,
  getPortfolio,
  savePortfolioItem,
  deletePortfolioItem,
  getAgendaEvents,
  saveAgendaEvent,
  deleteAgendaEvent,
  getDirectoryContacts,
  saveDirectoryContact,
  deleteDirectoryContact,
  getRealEstateProjects,
  saveRealEstateProject,
  deleteRealEstateProject,
  getRealEstateUnits,
  saveRealEstateUnit,
  saveRealEstateUnitsBulk,
  deleteRealEstateUnit,
  getRealEstateSales,
  saveRealEstateSale,
  deleteRealEstateSale,
  getInventoryItems,
  saveInventoryItem,
  deleteInventoryItem
} from './db/supabase';
import { HardHat, Plus, Search, Calendar, Landmark, Menu } from 'lucide-react';
import Portfolio from './components/Portfolio';
import { getCachedData, setCachedData } from './db/storage';
import { 
  parseUrlState, 
  findProjectFromUrl, 
  syncUrlAndTitle,
  slugify 
} from './utils/urlRouter';

export default function App() {
  const initialUrlState = useRef(parseUrlState());
  const [currentUser, setCurrentUser] = useState(null);
  const [isLocked, setIsLocked] = useState(false);
  const [currentTab, setTab] = useState(() => initialUrlState.current.tab || 'dashboard');
  const [toasts, setToasts] = useState([]);
  const [confirmData, setConfirmData] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [projects, setProjects] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [portfolio, setPortfolio] = useState([]);
  const [personnel, setPersonnel] = useState([]);
  const [agendaEvents, setAgendaEvents] = useState([]);
  const [directoryContacts, setDirectoryContacts] = useState([]);
  const [reProjects, setReProjects] = useState([]);
  const [reUnits, setReUnits] = useState([]);
  const [reSales, setReSales] = useState([]);
  const [sellersList, setSellersList] = useState([]);
  const [inventoryItems, setInventoryItems] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(() => initialUrlState.current.projectId || null);
  const [projectSubTab, setProjectSubTab] = useState(() => initialUrlState.current.subTab || 'general');
  const [isEditingProject, setIsEditingProject] = useState(() => initialUrlState.current.isEditing || false);
  const [showProjectForm, setShowProjectForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [projectSearch, setProjectSearch] = useState('');
  const [isGlobalLoading, setIsGlobalLoading] = useState(false);
  const [quickSwitcherEnabled, setQuickSwitcherEnabled] = useState(() => {
    return localStorage.getItem('habitech_quick_switcher_enabled') !== 'false';
  });
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('habitech_theme') || 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'light') {
      document.documentElement.classList.add('theme-light');
      document.body.classList.add('theme-light');
    } else {
      document.documentElement.classList.remove('theme-light');
      document.body.classList.remove('theme-light');
    }
    localStorage.setItem('habitech_theme', theme);
  }, [theme]);

  const handleToggleTheme = (newTheme) => {
    if (typeof newTheme === 'string') {
      setTheme(newTheme);
    } else {
      setTheme(prev => prev === 'light' ? 'dark' : 'light');
    }
  };
  const loadingCountRef = useRef(0);
  const isNavigatingHistoryRef = useRef(false);
  const initialUrlHandledRef = useRef(false);

  const handleToggleQuickSwitcher = (val) => {
    const nextVal = typeof val === 'boolean' ? val : !quickSwitcherEnabled;
    setQuickSwitcherEnabled(nextVal);
    localStorage.setItem('habitech_quick_switcher_enabled', String(nextVal));
  };

  // Override window.alert and window.confirm with premium custom UI elements
  useEffect(() => {
    window.showToast = (message, type = 'info') => {
      const id = Date.now() + Math.random();
      setToasts(prev => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== id));
      }, 4000);
    };

    window.alert = (message) => {
      let type = 'info';
      const lower = message.toLowerCase();
      if (lower.includes('error') || lower.includes('falló') || lower.includes('no se pudo') || lower.includes('válido') || lower.includes('ingresa') || lower.includes('incorrecto') || lower.includes('error')) {
        type = 'error';
      } else if (lower.includes('guardado') || lower.includes('éxito') || lower.includes('creado') || lower.includes('actualizado') || lower.includes('eliminado') || lower.includes('correcto') || lower.includes('bien')) {
        type = 'success';
      }
      window.showToast(message, type);
    };

    window.confirmDialog = (message) => {
      return new Promise((resolve) => {
        setConfirmData({
          message,
          resolve: (result) => {
            setConfirmData(null);
            resolve(result);
          }
        });
      });
    };

    window.setGlobalLoading = (state, force = false) => {
      if (force) {
        loadingCountRef.current = 0;
        setIsGlobalLoading(false);
        return;
      }
      if (state) {
        loadingCountRef.current += 1;
        setIsGlobalLoading(true);
      } else {
        loadingCountRef.current = Math.max(0, loadingCountRef.current - 1);
        if (loadingCountRef.current === 0) {
          setIsGlobalLoading(false);
        }
      }
    };
  }, []);

  // Initial database setup and session recovery
  useEffect(() => {
    const initApp = async () => {
      try {
        const savedSession = localStorage.getItem('habitech_user_session');
        if (savedSession) {
          setCurrentUser(JSON.parse(savedSession));
        }
        await seedMockData();
        await loadData();
      } catch (err) {
        console.error('Initialization error:', err);
      } finally {
        setLoading(false);
      }
    };
    initApp();
  }, []);

  const loadData = async () => {
    // 1. Try loading cached data first for instant load
    try {
      const [cachedProjects, cachedTransactions, cachedPortfolio, cachedPersonnel, cachedAgenda, cachedContacts] = await Promise.all([
        getCachedData('supabase_projects'),
        getCachedData('supabase_transactions'),
        getCachedData('supabase_portfolio'),
        getCachedData('supabase_personnel'),
        getCachedData('supabase_agenda'),
        getCachedData('supabase_contacts')
      ]);

      if (cachedProjects) setProjects(cachedProjects);
      if (cachedTransactions) setTransactions(cachedTransactions);
      if (cachedPortfolio) setPortfolio(cachedPortfolio);
      if (cachedPersonnel) setPersonnel(cachedPersonnel);
      if (cachedAgenda) setAgendaEvents(cachedAgenda);
      if (cachedContacts) setDirectoryContacts(cachedContacts);
    } catch (cacheErr) {
      console.warn('Failed to load cached projects/transactions:', cacheErr);
    }

    // 2. Fetch fresh data from Supabase independently per table so a slow/heavy table
    // never blocks loading or caching projects and other modules.
    try {
      const allProj = await getAll('projects');
      setProjects(allProj);
      setCachedData('supabase_projects', allProj).catch(() => {});
    } catch (projErr) {
      console.error('Error loading projects:', projErr);
    }

    try {
      const allTx = await getAll('transactions');
      setTransactions(allTx);
      setCachedData('supabase_transactions', allTx).catch(() => {});
    } catch (txErr) {
      console.error('Error loading transactions:', txErr);
    }

    try {
      const allPort = await getPortfolio();
      setPortfolio(allPort);
      if (allPort.length > 0) setCachedData('supabase_portfolio', allPort).catch(() => {});
    } catch (portErr) {
      console.warn('Portfolio table may not exist yet in Supabase. Check supabase_schema.sql.', portErr);
    }

    try {
      const allPersonnel = await getAll('personnel');
      setPersonnel(allPersonnel);
      if (allPersonnel.length > 0) setCachedData('supabase_personnel', allPersonnel).catch(() => {});
    } catch (personnelErr) {
      console.warn('Personnel table may not exist yet in Supabase. Check supabase_schema.sql.', personnelErr);
    }

    try {
      const allAgenda = await getAgendaEvents();
      setAgendaEvents(allAgenda);
      if (allAgenda.length > 0) setCachedData('supabase_agenda', allAgenda).catch(() => {});
    } catch (agendaErr) {
      console.warn('Agenda fetch issue:', agendaErr);
    }

    try {
      const allContacts = await getDirectoryContacts();
      setDirectoryContacts(allContacts);
      if (allContacts.length > 0) setCachedData('supabase_contacts', allContacts).catch(() => {});
    } catch (contactErr) {
      console.warn('Directory contacts fetch issue:', contactErr);
    }

    try {
      const [allReProj, allReUnits, allReSales] = await Promise.all([
        getRealEstateProjects(),
        getRealEstateUnits(),
        getRealEstateSales()
      ]);
      setReProjects(allReProj);
      setReUnits(allReUnits);
      setReSales(allReSales);
    } catch (reErr) {
      console.warn('Real estate fetch issue:', reErr);
    }

    try {
      const allUsers = await getUsers();
      setSellersList(allUsers.filter(u => ['seller', 'admin', 'editor'].includes(u.role)));
    } catch (usersErr) {
      console.warn('Users fetch issue:', usersErr);
    }

    try {
      const allInv = await getInventoryItems();
      setInventoryItems(allInv);
    } catch (invErr) {
      console.warn('Inventory fetch issue:', invErr);
    }
  };

  // --- Inventory & Surplus Handlers ---
  const handleSaveInventoryItem = async (invData) => {
    const saved = await saveInventoryItem(invData);
    setInventoryItems(prev => {
      const exists = prev.some(i => i.id === saved.id);
      return exists ? prev.map(i => (i.id === saved.id ? saved : i)) : [saved, ...prev];
    });
    window.showToast?.('Artículo guardado en inventario', 'success');
    return saved;
  };

  const handleDeleteInventoryItem = async (id) => {
    await deleteInventoryItem(id);
    setInventoryItems(prev => prev.filter(i => i.id !== id));
    window.showToast?.('Artículo eliminado del inventario', 'success');
  };

  // --- Real Estate Handlers ---
  const handleSaveReProject = async (projData) => {
    const saved = await saveRealEstateProject(projData);
    setReProjects(prev => {
      const exists = prev.some(p => p.id === saved.id);
      return exists ? prev.map(p => (p.id === saved.id ? saved : p)) : [saved, ...prev];
    });
    window.showToast?.('Proyecto inmobiliario guardado', 'success');
    return saved;
  };

  const handleDeleteReProject = async (id) => {
    await deleteRealEstateProject(id);
    setReProjects(prev => prev.filter(p => p.id !== id));
    window.showToast?.('Proyecto inmobiliario eliminado', 'success');
  };

  const handleSaveReUnit = async (unitData) => {
    const saved = await saveRealEstateUnit(unitData);
    setReUnits(prev => {
      const exists = prev.some(u => u.id === saved.id);
      return exists ? prev.map(u => (u.id === saved.id ? saved : u)) : [saved, ...prev];
    });
    window.showToast?.('Lote / propiedad guardado correctamente', 'success');
    return saved;
  };

  const handleSaveReUnitsBulk = async (unitsArray) => {
    const savedList = await saveRealEstateUnitsBulk(unitsArray);
    setReUnits(prev => {
      const map = new Map(prev.map(u => [u.id, u]));
      savedList.forEach(u => map.set(u.id, u));
      return Array.from(map.values());
    });
    window.showToast?.(`${savedList.length} lotes creados exitosamente`, 'success');
    return savedList;
  };

  const handleDeleteReUnit = async (id) => {
    await deleteRealEstateUnit(id);
    setReUnits(prev => prev.filter(u => u.id !== id));
    window.showToast?.('Unidad eliminada', 'success');
  };

  const handleSaveReSale = async (saleData) => {
    const saved = await saveRealEstateSale(saleData);
    setReSales(prev => {
      const exists = prev.some(s => s.id === saved.id);
      return exists ? prev.map(s => (s.id === saved.id ? saved : s)) : [saved, ...prev];
    });
    window.showToast?.('Operación inmobiliaria guardada', 'success');
    return saved;
  };

  const handleDeleteReSale = async (id) => {
    await deleteRealEstateSale(id);
    setReSales(prev => prev.filter(s => s.id !== id));
    window.showToast?.('Venta eliminada', 'success');
  };

  const handleSaveAgendaEvent = async (eventData) => {
    try {
      window.setGlobalLoading(true);
      await saveAgendaEvent(eventData);
      const updated = await getAgendaEvents();
      setAgendaEvents(updated);
      window.showToast?.('Evento guardado en la agenda exitosamente', 'success');
    } catch (err) {
      console.error('Error saving agenda event:', err);
      window.showToast?.('Error al guardar el evento', 'error');
    } finally {
      window.setGlobalLoading(false);
    }
  };

  const handleDeleteAgendaEvent = async (id) => {
    if (await window.confirmDialog('¿Estás seguro de eliminar este evento o cita de la agenda?')) {
      try {
        window.setGlobalLoading(true);
        await deleteAgendaEvent(id);
        const updated = await getAgendaEvents();
        setAgendaEvents(updated);
        window.showToast?.('Evento eliminado de la agenda', 'success');
      } catch (err) {
        console.error('Error deleting agenda event:', err);
        window.showToast?.('Error al eliminar evento', 'error');
      } finally {
        window.setGlobalLoading(false);
      }
    }
  };

  const handleSaveDirectoryContact = async (contactData) => {
    try {
      window.setGlobalLoading(true);
      await saveDirectoryContact(contactData);
      const updated = await getDirectoryContacts();
      setDirectoryContacts(updated);
      window.showToast?.('Contacto guardado exitosamente', 'success');
    } catch (err) {
      console.error('Error saving contact:', err);
      window.showToast?.('Error al guardar el contacto', 'error');
    } finally {
      window.setGlobalLoading(false);
    }
  };

  const handleDeleteDirectoryContact = async (id) => {
    if (await window.confirmDialog('¿Estás seguro de eliminar este contacto de la agenda?')) {
      try {
        window.setGlobalLoading(true);
        await deleteDirectoryContact(id);
        const updated = await getDirectoryContacts();
        setDirectoryContacts(updated);
        window.showToast?.('Contacto eliminado de la agenda', 'success');
      } catch (err) {
        console.error('Error deleting contact:', err);
        window.showToast?.('Error al eliminar el contacto', 'error');
      } finally {
        window.setGlobalLoading(false);
      }
    }
  };

  const handleSavePortfolioItem = async (updatedItem) => {
    try {
      await savePortfolioItem(updatedItem);
      await loadData();
    } catch (err) {
      console.error('Error saving portfolio item:', err);
      alert('Ocurrió un error al guardar el proyecto del portafolio.');
    }
  };

  const handleDeletePortfolioItem = async (id) => {
    if (currentUser.role === 'viewer') return;
    if (await window.confirmDialog('¿Estás seguro de eliminar este proyecto del portafolio?')) {
      try {
        await deletePortfolioItem(id);
        await loadData();
      } catch (err) {
        console.error('Error deleting portfolio item:', err);
        alert('Ocurrió un error al eliminar el proyecto.');
      }
    }
  };

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
    setIsLocked(false);
    localStorage.setItem('habitech_user_session', JSON.stringify(user));
    if (user.role === 'seller') {
      setTab('realestate');
      setSelectedProjectId(null);
    } else if (user.role === 'client' || user.role === 'disign' || user.role === 'design') {
      setTab('projects');
      if (user.projectIds && user.projectIds.length === 1) {
        setSelectedProjectId(user.projectIds[0]);
      } else {
        setSelectedProjectId(null);
      }
    }
  };

  const handleLogout = () => {
    setCurrentUser(null);
    setIsLocked(false);
    localStorage.removeItem('habitech_user_session');
    setTab('dashboard');
    setSelectedProjectId(null);
    setProjectSubTab('general');
    setIsEditingProject(false);
    syncUrlAndTitle({ tab: 'dashboard', replace: true });
  };

  // Add a new project or update an existing one
  const handleSaveProject = async (updatedProject, options = {}) => {
    const { rethrow = false, keepModalOpen = false, silent = false } = options;
    try {
      await saveItem('projects', updatedProject);
      // Immediately reflect saved project in UI & local cache so it is never hidden by other slow tables
      setProjects(prev => {
        const exists = prev.some(p => p.id === updatedProject.id);
        const next = exists
          ? prev.map(p => (p.id === updatedProject.id ? updatedProject : p))
          : [...prev, updatedProject];
        setCachedData('supabase_projects', next).catch(() => {});
        return next;
      });
      if (!keepModalOpen) {
        setShowProjectForm(false);
      }
      if (!silent) {
        window.showToast?.('Obra guardada correctamente', 'success');
      }
      // Refresh projects from Supabase in the background
      getAll('projects')
        .then(freshProj => {
          setProjects(freshProj);
          setCachedData('supabase_projects', freshProj).catch(() => {});
        })
        .catch(err => console.warn('Background projects refresh warning:', err));
      return true;
    } catch (err) {
      console.error('Error saving project:', err);
      const detail = err?.message || err?.code || 'Error de conexión o tiempo de espera agotado';
      if (rethrow) {
        throw err;
      }
      if (!silent) {
        window.showToast?.(`Error al guardar el proyecto: ${detail}`, 'error');
      }
      alert(`Error al guardar el proyecto: ${detail}`);
      return false;
    }
  };

  // Delete a project completely
  const handleDeleteProject = async (projId) => {
    if (currentUser.role === 'viewer') return;
    if (await window.confirmDialog('¿Estás seguro de eliminar esta obra? Todos sus datos se borrarán.')) {
      try {
        await deleteItem('projects', projId);
        setProjects(prev => {
          const next = prev.filter(p => p.id !== projId);
          setCachedData('supabase_projects', next).catch(() => {});
          return next;
        });
        setSelectedProjectId(null);
        setProjectSubTab('general');
        setIsEditingProject(false);
        window.showToast?.('Obra eliminada correctamente', 'success');
      } catch (err) {
        console.error('Error deleting project:', err);
        alert(`Error al eliminar la obra: ${err?.message || err?.code || ''}`);
      }
    }
  };

  // Log global transactions (from invoice payments, project detail purchases, or real estate)
  // Uses immediate state + IndexedDB cache update so the user sees the purchase right away,
  // then persists to Supabase and seamlessly reconciles with the fresh database record.
  const logGlobalTransaction = async (newTx, options = {}) => {
    const { rethrow = false } = options;
    const txId = newTx.id || `tx_${Date.now()}`;
    const txOptimistic = {
      ...newTx,
      id: txId,
      _syncing: true
    };

    // 1. Immediately reflect in UI & IndexedDB cache
    setTransactions(prev => {
      const exists = prev.some(t => String(t.id) === String(txId));
      const next = exists
        ? prev.map(t => (String(t.id) === String(txId) ? txOptimistic : t))
        : [txOptimistic, ...prev];
      setCachedData('supabase_transactions', next).catch(() => {});
      return next;
    });

    try {
      const txToPersist = { ...newTx, id: txId };
      delete txToPersist._syncing;

      await saveItem('transactions', txToPersist);

      // 2. Mark as synced in UI & IndexedDB cache
      setTransactions(prev => {
        const exists = prev.some(t => String(t.id) === String(txId));
        const next = exists
          ? prev.map(t => (String(t.id) === String(txId) ? txToPersist : t))
          : [txToPersist, ...prev];
        setCachedData('supabase_transactions', next).catch(() => {});
        return next;
      });

      // 3. Reconcile quietly with Supabase in the background so DB remains source of truth
      getAll('transactions')
        .then(freshTx => {
          if (Array.isArray(freshTx) && freshTx.length > 0) {
            // Ensure the just-saved item isn't lost if DB read lagged slightly
            const hasSaved = freshTx.some(t => String(t.id) === String(txId));
            const merged = hasSaved ? freshTx : [txToPersist, ...freshTx];
            setTransactions(merged);
            setCachedData('supabase_transactions', merged).catch(() => {});
          }
        })
        .catch(bgErr => console.warn('Background transactions refresh warning:', bgErr));

      return txToPersist;
    } catch (err) {
      console.error('Error logging transaction:', err);
      // Remove optimistic pending marker or revert if save failed
      setTransactions(prev => {
        const next = prev.filter(t => !(String(t.id) === String(txId) && t._syncing));
        setCachedData('supabase_transactions', next).catch(() => {});
        return next;
      });
      if (rethrow) throw err;
    }
  };

  // Helper to accurately locate which budget item matches an expense transaction
  const findMatchingBudgetItemIndex = (budgetItems, tx) => {
    if (!budgetItems || budgetItems.length === 0 || !tx) return -1;
    
    // 1. Match by budgetItemId / item.id
    if (tx.budgetItemId) {
      const idx = budgetItems.findIndex(b => (b.id && String(b.id) === String(tx.budgetItemId)) || b.name === tx.budgetItemId);
      if (idx !== -1) return idx;
    }

    // 2. Match by budgetItemName
    if (tx.budgetItemName) {
      const idx = budgetItems.findIndex(b => b.name === tx.budgetItemName);
      if (idx !== -1) return idx;
    }

    // 3. Match by description prefix ("NombreRenglón || ...")
    if (tx.description && tx.description.includes(' || ')) {
      const prefix = tx.description.split(' || ')[0]?.trim();
      const idx = budgetItems.findIndex(b => b.name === prefix);
      if (idx !== -1) return idx;
    }

    // 4. Match by contractor ONLY if no budget item was specified AND only 1 budget item has this contractor
    if (tx.personnelId) {
      const matches = budgetItems
        .map((b, i) => ({ b, i }))
        .filter(({ b }) => b.personnelId && String(b.personnelId) === String(tx.personnelId));
      if (matches.length === 1) return matches[0].i;
    }

    // 5. Match by category if exactly one item in project has that category
    if (tx.category) {
      const matches = budgetItems.map((b, i) => ({ b, i })).filter(({ b }) => b.category === tx.category);
      if (matches.length === 1) return matches[0].i;
    }

    return -1;
  };

  // Log manual transactions and automatically update project budget or milestone payments
  const handleAddManualTransaction = async (newTx) => {
    try {
      const paymentId = newTx.paymentId || `pay_${Date.now()}`;
      const txWithId = {
        ...newTx,
        id: newTx.id || `tx_${new Date().getTime()}`,
        paymentId
      };
      
      // 1. If transaction is tied to a specific project and is an Income (Cobro a Cliente), sync to paymentPlan milestones!
      // NOTE: If skipMilestoneSync is true (e.g. called from ProjectDetail which already updates and persists paymentPlan),
      // we only record the global transaction without concurrently overwriting the project in the database.
      if (newTx.projectId && newTx.projectId !== 'general' && newTx.type === 'income' && !newTx.skipMilestoneSync) {
        const freshProjects = await getAll('projects');
        const targetProj = freshProjects.find(p => p.id === newTx.projectId) || projects.find(p => p.id === newTx.projectId);
        if (targetProj) {
          const newPaymentItem = {
            id: paymentId,
            amount: newTx.amount,
            date: newTx.date,
            method: newTx.method || 'Transferencia',
            files: newTx.receiptBase64 
              ? [{ fileName: 'Comprobante de Caja', fileType: 'image', fileBase64: newTx.receiptBase64 }] 
              : (newTx.files || [])
          };

          let updatedPaymentPlan = [...(targetProj.paymentPlan || [])];
          let targetMilestone = null;

          if (newTx.milestoneId) {
            targetMilestone = updatedPaymentPlan.find(m => m.id === newTx.milestoneId);
          }

          // If milestoneId not found or not specified, pick the first milestone with remaining balance or first milestone
          if (!targetMilestone && updatedPaymentPlan.length > 0) {
            targetMilestone = updatedPaymentPlan.find(m => {
              const mPaid = (m.payments || []).reduce((s, p) => s + p.amount, 0);
              return mPaid < m.amount;
            }) || updatedPaymentPlan[0];
          }

          if (targetMilestone) {
            updatedPaymentPlan = updatedPaymentPlan.map(m => {
              if (m.id === targetMilestone.id) {
                const existing = m.payments || (m.status === 'paid' ? [{ id: 'legacy', amount: m.amount, date: m.paidDate || m.dueDate, method: 'Transferencia', files: [] }] : []);
                const updatedPayments = [...existing, newPaymentItem];
                const hitoTotalPaid = updatedPayments.reduce((s, p) => s + p.amount, 0);
                const updatedStatus = hitoTotalPaid >= m.amount ? 'paid' : 'partial';
                return {
                  ...m,
                  payments: updatedPayments,
                  status: updatedStatus,
                  paidDate: updatedStatus === 'paid' ? newTx.date : (m.paidDate || null)
                };
              }
              return m;
            });

            txWithId.milestoneId = targetMilestone.id;
            txWithId.milestoneName = targetMilestone.name;
          } else {
            // If project has no payment plan milestones at all, create an initial milestone
            const newMilestone = {
              id: 'h_' + Date.now(),
              name: newTx.description || 'Cobro Inicial / Abono',
              amount: newTx.amount,
              percentage: 100,
              status: 'paid',
              dueDate: newTx.date,
              paidDate: newTx.date,
              payments: [newPaymentItem]
            };
            updatedPaymentPlan = [newMilestone];
            txWithId.milestoneId = newMilestone.id;
            txWithId.milestoneName = newMilestone.name;
          }

          const updatedProj = { ...targetProj, paymentPlan: updatedPaymentPlan };
          await saveItem('projects', updatedProj);
        }
      }

      // 2. If transaction is tied to a specific project and is an expense, sync accurately to its budget item
      if (newTx.projectId && newTx.projectId !== 'general' && newTx.type === 'expense') {
        const freshProjects = await getAll('projects');
        const targetProj = freshProjects.find(p => p.id === newTx.projectId) || projects.find(p => p.id === newTx.projectId);
        if (targetProj && targetProj.budgetItems && targetProj.budgetItems.length > 0) {
          const matchIdx = findMatchingBudgetItemIndex(targetProj.budgetItems, newTx);
          if (matchIdx !== -1) {
            const updatedBudget = targetProj.budgetItems.map((item, idx) => {
              if (idx === matchIdx) {
                return { ...item, actual: (item.actual || 0) + newTx.amount };
              }
              return item;
            });
            const updatedProj = { ...targetProj, budgetItems: updatedBudget };
            await saveItem('projects', updatedProj);
          }
        }
      }

      // Save the transaction in ledger (with immediate UI + cache update)
      await logGlobalTransaction(txWithId, { rethrow: true });

      // Refresh projects in background if tied to a project
      if (newTx.projectId && newTx.projectId !== 'general') {
        getAll('projects')
          .then(freshProj => {
            setProjects(freshProj);
            setCachedData('supabase_projects', freshProj).catch(() => {});
          })
          .catch(() => {});
      }
    } catch (err) {
      console.error('Error saving manual transaction:', err);
      alert('Ocurrió un error al registrar el movimiento.');
    }
  };

  // Update transaction and adjust associated project budgets and milestone payments if applicable
  const handleUpdateTransaction = async (updatedTx, oldTx) => {
    try {
      // 1. Save updated transaction
      await saveItem('transactions', updatedTx);

      const freshProjects = await getAll('projects');

      // 2. Adjust milestone payments if old transaction was project income
      if (oldTx && oldTx.projectId && oldTx.projectId !== 'general' && oldTx.type === 'income') {
        const oldProj = freshProjects.find(p => p.id === oldTx.projectId);
        if (oldProj && oldProj.paymentPlan) {
          const paymentId = oldTx.paymentId || (oldTx.id && String(oldTx.id).startsWith('tx_pay_') ? String(oldTx.id).replace('tx_pay_', '') : oldTx.id);
          const updatedPlan = oldProj.paymentPlan.map(m => {
            if (m.payments) {
              const filtered = m.payments.filter(p => p.id !== paymentId && `tx_pay_${p.id}` !== oldTx.id && p.id !== oldTx.id);
              const hitoTotalPaid = filtered.reduce((s, p) => s + p.amount, 0);
              const updatedStatus = hitoTotalPaid >= m.amount ? 'paid' : (hitoTotalPaid > 0 ? 'partial' : 'pending');
              return {
                ...m,
                payments: filtered,
                status: updatedStatus,
                paidDate: updatedStatus === 'paid' ? (filtered[filtered.length - 1]?.date || null) : null
              };
            }
            return m;
          });
          await saveItem('projects', { ...oldProj, paymentPlan: updatedPlan });
        }
      }

      // 3. If updated transaction is active project income (not canceled), add/update in target project
      const isCanceled = updatedTx.description && (updatedTx.description.startsWith('[CANCELADO]') || updatedTx.description.startsWith('[ANULADO]'));
      if (!isCanceled && updatedTx.projectId && updatedTx.projectId !== 'general' && updatedTx.type === 'income' && updatedTx.amount > 0) {
        const freshProjects2 = await getAll('projects');
        const targetProj = freshProjects2.find(p => p.id === updatedTx.projectId);
        if (targetProj && targetProj.paymentPlan) {
          const paymentId = updatedTx.paymentId || `pay_${Date.now()}`;
          const newPaymentItem = {
            id: paymentId,
            amount: updatedTx.amount,
            date: updatedTx.date,
            method: updatedTx.method || 'Transferencia',
            files: updatedTx.receiptBase64 
              ? [{ fileName: 'Comprobante de Caja', fileType: 'image', fileBase64: updatedTx.receiptBase64 }] 
              : (updatedTx.files || [])
          };

          let targetMilestone = targetProj.paymentPlan.find(m => m.id === updatedTx.milestoneId) || targetProj.paymentPlan[0];
          if (targetMilestone) {
            const updatedPlan = targetProj.paymentPlan.map(m => {
              if (m.id === targetMilestone.id) {
                const existing = m.payments || [];
                const updatedPayments = [...existing.filter(p => p.id !== paymentId && p.id !== updatedTx.id), newPaymentItem];
                const hitoTotalPaid = updatedPayments.reduce((s, p) => s + p.amount, 0);
                const updatedStatus = hitoTotalPaid >= m.amount ? 'paid' : 'partial';
                return {
                  ...m,
                  payments: updatedPayments,
                  status: updatedStatus,
                  paidDate: updatedStatus === 'paid' ? updatedTx.date : (m.paidDate || null)
                };
              }
              return m;
            });
            await saveItem('projects', { ...targetProj, paymentPlan: updatedPlan });
          }
        }
      }

      // 4. Adjust budgets for expenses
      // 4. Adjust budgets for expenses accurately on specific matching items
      if (oldTx && oldTx.projectId && oldTx.projectId !== 'general' && oldTx.type === 'expense') {
        const freshProjects3 = await getAll('projects');
        const oldProj = freshProjects3.find(p => p.id === oldTx.projectId);
        if (oldProj && oldProj.budgetItems && oldProj.budgetItems.length > 0) {
          const oldMatchIdx = findMatchingBudgetItemIndex(oldProj.budgetItems, oldTx);
          if (oldMatchIdx !== -1) {
            const updatedBudget = oldProj.budgetItems.map((item, idx) => {
              if (idx === oldMatchIdx) {
                return { ...item, actual: Math.max(0, (item.actual || 0) - oldTx.amount) };
              }
              return item;
            });
            await saveItem('projects', { ...oldProj, budgetItems: updatedBudget });
          }
        }
      }

      if (!isCanceled && updatedTx.projectId && updatedTx.projectId !== 'general' && updatedTx.type === 'expense' && updatedTx.amount > 0) {
        const freshProjects4 = await getAll('projects');
        const targetProj = freshProjects4.find(p => p.id === updatedTx.projectId);
        if (targetProj && targetProj.budgetItems && targetProj.budgetItems.length > 0) {
          const newMatchIdx = findMatchingBudgetItemIndex(targetProj.budgetItems, updatedTx);
          if (newMatchIdx !== -1) {
            const updatedBudget = targetProj.budgetItems.map((item, idx) => {
              if (idx === newMatchIdx) {
                return { ...item, actual: (item.actual || 0) + updatedTx.amount };
              }
              return item;
            });
            await saveItem('projects', { ...targetProj, budgetItems: updatedBudget });
          }
        }
      }

      await loadData();
    } catch (err) {
      console.error('Error updating transaction:', err);
      alert('Ocurrió un error al actualizar la transacción.');
    }
  };

  const isClient = currentUser?.role === 'client';
  const isDesign = currentUser?.role === 'disign' || currentUser?.role === 'design';
  const isSeller = currentUser?.role === 'seller';
  const clientProjects = isClient
    ? projects.filter(p => {
        const pDoc = String(p.clientDocumentId || '').trim();
        const userDoc = String(currentUser.clientDocumentId || '').trim();
        return (pDoc && userDoc && (pDoc === userDoc || pDoc.replace(/\D/g, '') === userDoc.replace(/\D/g, ''))) ||
               (currentUser.projectIds && currentUser.projectIds.includes(p.id));
      })
    : projects;

  // Auto-redirect client, design, or seller to their allowed tab
  useEffect(() => {
    if (isSeller) {
      if (currentTab !== 'realestate') {
        setTab('realestate');
      }
      if (selectedProjectId) {
        setSelectedProjectId(null);
      }
      return;
    }
    if (isClient || isDesign) {
      if (currentTab !== 'projects') {
        setTab('projects');
      }
    }
    if (isClient && clientProjects.length === 1 && !selectedProjectId) {
      setSelectedProjectId(clientProjects[0].id);
    }
  }, [isClient, isDesign, isSeller, currentTab, clientProjects.length, selectedProjectId]);

  const activeProject = (isClient ? clientProjects : projects).find(p => p.id === selectedProjectId);

  // Helper functions for clean URL and state navigation
  const handleOpenProject = (id, subTab = 'general', isEditing = false) => {
    setSelectedProjectId(id);
    setTab('projects');
    setProjectSubTab(subTab);
    setIsEditingProject(isEditing);
  };

  const handleBackToProjectList = () => {
    setSelectedProjectId(null);
    setProjectSubTab('general');
    setIsEditingProject(false);
  };

  // Match initial project from URL once projects are loaded
  useEffect(() => {
    if (initialUrlHandledRef.current) return;
    if (projects.length === 0) return;

    initialUrlHandledRef.current = true;
    const available = isClient ? clientProjects : projects;

    const { projectId, obraSlug, subTab, isEditing } = initialUrlState.current;
    if (projectId || obraSlug) {
      const match = findProjectFromUrl(available, { projectId, obraSlug });
      if (match) {
        setSelectedProjectId(match.id);
        setTab('projects');
        if (subTab) setProjectSubTab(subTab);
        if (isEditing && currentUser?.role !== 'viewer' && currentUser?.role !== 'client') {
          setIsEditingProject(true);
        }
      }
    }
    // Clear initialUrlState to avoid stale re-matching during navigation
    initialUrlState.current = {};
  }, [projects, clientProjects, isClient, currentUser]);

  // Handle browser Back / Forward navigation (popstate)
  useEffect(() => {
    const handlePopState = () => {
      isNavigatingHistoryRef.current = true;
      const urlState = parseUrlState();
      setTab(urlState.tab || 'dashboard');

      const available = isClient ? clientProjects : projects;
      const match = findProjectFromUrl(available, {
        projectId: urlState.projectId,
        obraSlug: urlState.obraSlug
      });

      setSelectedProjectId(match ? match.id : (urlState.projectId || null));
      setProjectSubTab(urlState.subTab || 'general');
      setIsEditingProject(urlState.isEditing || false);

      syncUrlAndTitle({
        tab: urlState.tab || 'dashboard',
        project: match || null,
        subTab: urlState.subTab || 'general',
        isEditing: urlState.isEditing || false,
        replace: true
      });

      setTimeout(() => {
        isNavigatingHistoryRef.current = false;
      }, 60);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [projects, clientProjects, isClient]);

  // Synchronize URL and title whenever tab, project, section, or edit state changes
  useEffect(() => {
    if (loading || isNavigatingHistoryRef.current || !currentUser) return;

    syncUrlAndTitle({
      tab: currentTab,
      project: activeProject || null,
      subTab: projectSubTab,
      isEditing: isEditingProject,
      replace: false
    });
  }, [currentTab, activeProject, projectSubTab, isEditingProject, loading, currentUser]);

  // Inactivity tracking (5 minutes lock for staff, auto-logout for clients)
  useEffect(() => {
    if (!currentUser || isLocked) {
      return;
    }

    const INACTIVITY_TIMEOUT = 5 * 60 * 1000; // 5 minutes
    let timeoutId;

    const resetTimer = () => {
      if (timeoutId) clearTimeout(timeoutId);
      timeoutId = setTimeout(() => {
        if (currentUser.role === 'client') {
          handleLogout();
        } else {
          setIsLocked(true);
        }
      }, INACTIVITY_TIMEOUT);
    };

    const activityEvents = ['mousemove', 'keydown', 'mousedown', 'click', 'scroll', 'touchstart'];

    const handleUserActivity = () => {
      resetTimer();
    };

    activityEvents.forEach(event => {
      window.addEventListener(event, handleUserActivity);
    });

    // Initialize timer
    resetTimer();

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      activityEvents.forEach(event => {
        window.removeEventListener(event, handleUserActivity);
      });
    };
  }, [currentUser, isLocked]);

  // Filtering projects
  const filteredProjects = (isClient ? clientProjects : projects).filter(p => 
    p.name.toLowerCase().includes(projectSearch.toLowerCase()) ||
    p.clientName.toLowerCase().includes(projectSearch.toLowerCase()) ||
    (p.location.address || '').toLowerCase().includes(projectSearch.toLowerCase()) ||
    (p.location.customAddress || '').toLowerCase().includes(projectSearch.toLowerCase())
  );

  if (loading) {
    return (
      <div style={{ display: 'flex', height: '100vh', width: '100vw', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-primary)', flexDirection: 'column', gap: '20px' }}>
        <svg width="40" height="40" viewBox="0 0 50 50" style={{ animation: 'spin 1s linear infinite' }}>
          <circle cx="25" cy="25" r="20" fill="none" stroke="var(--primary-cyan)" strokeWidth="4" strokeDasharray="31.4 31.4" />
        </svg>
        <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Cargando Habitech Constructor...</span>
        <style>{`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  if (!currentUser) {
    return <Login onLoginSuccess={handleLoginSuccess} projects={projects} />;
  }


  return (
    <div className="app-container">
      {/* Mobile Top Header Bar */}
      <header className="mobile-header glass-panel">
        <button 
          type="button" 
          className="btn-icon" 
          style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)' }}
          onClick={() => setIsSidebarOpen(true)}
        >
          <Menu size={20} />
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <svg width="24" height="24" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M 24 20 H 42 V 26 H 36 V 74 H 42 V 80 H 24 V 74 H 30 V 26 H 24 Z" fill="#FF6D00" />
            <path d="M 58 20 H 76 V 26 H 70 V 74 H 76 V 80 H 58 V 74 H 64 V 26 H 58 Z" fill="#FF6D00" />
            <path d="M 36 48 C 42 36, 58 64, 70 52 C 70 58, 58 70, 36 54 Z" fill="#FF6D00" />
          </svg>
          <span style={{ fontWeight: 800, color: '#FF6D00', fontSize: '1.1rem', letterSpacing: '0.5px' }}>HABITECH</span>
        </div>
        <div style={{ width: '36px' }} />
      </header>

      {/* Mobile Sidebar Overlay */}
      {isSidebarOpen && (
        <div 
          className="sidebar-overlay" 
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      {/* Navigation Sidebar */}
      <Sidebar 
        currentTab={currentTab} 
        setTab={(tab) => { 
          setTab(tab); 
          setSelectedProjectId(null); 
          setProjectSubTab('general');
          setIsEditingProject(false);
          setIsSidebarOpen(false); 
        }} 
        projectCount={isClient ? clientProjects.length : projects.length}
        currentUser={currentUser}
        onLogout={handleLogout}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="main-content">
        {/* Render Project Details if an active project is open */}
        {activeProject ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }}>
            <ProjectDetail 
              project={activeProject} 
              onBack={handleBackToProjectList}
              onUpdate={handleSaveProject}
              logGlobalTransaction={logGlobalTransaction}
              userRole={currentUser.role}
              transactions={transactions}
              personnel={personnel}
              currentSubTab={projectSubTab}
              onSubTabChange={(subTab) => setProjectSubTab(subTab)}
              isEditing={isEditingProject}
              onEditChange={(editing) => setIsEditingProject(editing)}
            />
            
            {currentUser.role !== 'viewer' && currentUser.role !== 'client' && !isDesign && (
              <div style={{ alignSelf: 'flex-start', marginTop: '20px' }}>
                <button 
                  type="button" 
                  className="btn btn-danger" 
                  style={{ fontSize: '0.85rem' }}
                  onClick={() => handleDeleteProject(activeProject.id)}
                >
                  Eliminar Obra Definitivamente
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Dashboard View */}
            {currentTab === 'dashboard' && (
              <Dashboard 
                projects={projects} 
                transactions={transactions} 
                currentUser={currentUser}
                onViewProject={(id) => handleOpenProject(id, 'general')}
              />
            )}

            {/* Project Directory List View */}
            {currentTab === 'projects' && (
              <div className="projects-directory animate-fade-in">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '25px', flexWrap: 'wrap', gap: '15px' }}>
                  <div>
                    <h1>{isClient ? 'Mis Obras y Proyectos' : isDesign ? 'Obras y Expedientes' : 'Obras y Proyectos'}</h1>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                      {isClient 
                        ? `Bienvenido ${currentUser.name}. Consulta el avance y documentación de tu obra.` 
                        : isDesign
                        ? `Bienvenido ${currentUser.name}. Consulta obras, sube planos y gestiona expedientes técnicos.`
                        : 'Directorio activo de frentes de obra y contrataciones.'}
                    </p>
                  </div>
                  {currentUser.role !== 'viewer' && currentUser.role !== 'client' && !isDesign && (
                    <button className="btn btn-primary" onClick={() => setShowProjectForm(true)}>
                      <Plus size={16} /> Registrar Nueva Obra
                    </button>
                  )}
                </div>

                {/* Toolbar Directory */}
                <div className="glass-panel" style={{ padding: '15px 20px', marginBottom: '25px', display: 'flex', gap: '15px' }}>
                  <div style={{ position: 'relative', flex: 1 }}>
                    <input
                      type="text"
                      className="form-control"
                      style={{ paddingLeft: '35px' }}
                      placeholder="Buscar por obra, cliente o dirección..."
                      value={projectSearch}
                      onChange={(e) => setProjectSearch(e.target.value)}
                    />
                    <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  </div>
                </div>

                {filteredProjects.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '60px 20px', color: 'var(--text-secondary)' }} className="glass-panel">
                    <HardHat size={48} style={{ color: 'var(--text-muted)', marginBottom: '15px' }} />
                    <p style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '5px' }}>No hay obras registradas</p>
                    <p style={{ fontSize: '0.85rem' }}>Crea tu primer proyecto de construcción presionando el botón superior.</p>
                  </div>
                ) : (
                  <div className="grid-3">
                    {filteredProjects.map(proj => (
                      <ProjectCard 
                        key={proj.id} 
                        project={proj} 
                        onSelect={(id) => handleOpenProject(id, 'general')}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* General Ledger Ledger View */}
            {currentTab === 'ledger' && (
              <Ledger 
                transactions={transactions} 
                projects={projects}
                personnel={personnel}
                onAddTransaction={handleAddManualTransaction}
                onUpdateTransaction={handleUpdateTransaction}
                userRole={currentUser.role}
              />
            )}

            {/* User Management View */}
            {currentTab === 'users' && currentUser.role === 'admin' && (
              <UserManagement currentUser={currentUser} />
            )}

            {/* Portfolio View */}
            {currentTab === 'portfolio' && (
              <Portfolio 
                portfolio={portfolio}
                userRole={currentUser.role}
                onSave={handleSavePortfolioItem}
                onDelete={handleDeletePortfolioItem}
              />
            )}

            {/* Real Estate / Administrador Inmobiliario View */}
            {currentTab === 'realestate' && (
              <RealEstateManager
                reProjects={reProjects}
                reUnits={reUnits}
                reSales={reSales}
                sellers={sellersList}
                currentUser={currentUser}
                onSaveProject={handleSaveReProject}
                onDeleteProject={handleDeleteReProject}
                onSaveUnit={handleSaveReUnit}
                onSaveUnitsBulk={handleSaveReUnitsBulk}
                onDeleteUnit={handleDeleteReUnit}
                onSaveSale={handleSaveReSale}
                onDeleteSale={handleDeleteReSale}
                onRecordPaymentToLedger={logGlobalTransaction}
              />
            )}

            {/* Inventory & Construction Surplus View */}
            {currentTab === 'inventory' && (
              <InventoryManager
                inventoryItems={inventoryItems}
                projects={projects}
                contacts={directoryContacts}
                personnel={personnel}
                userRole={currentUser.role}
                onSaveItem={handleSaveInventoryItem}
                onDeleteItem={handleDeleteInventoryItem}
                onLogTransaction={logGlobalTransaction}
                onUpdateProject={handleSaveProject}
              />
            )}

            {/* Agenda de Obra, Citas y Directorio de Contactos View */}
            {currentTab === 'agenda' && (
              <Agenda 
                projects={projects}
                personnel={personnel}
                events={agendaEvents}
                contacts={directoryContacts}
                onSaveEvent={handleSaveAgendaEvent}
                onDeleteEvent={handleDeleteAgendaEvent}
                onSaveContact={handleSaveDirectoryContact}
                onDeleteContact={handleDeleteDirectoryContact}
                onViewProject={(id) => handleOpenProject(id, 'general')}
                userRole={currentUser.role}
              />
            )}

            {/* Project Management View */}
            {currentTab === 'management' && (
              <ProjectManagement 
                projects={projects}
                onUpdateProject={handleSaveProject}
                onViewProject={(id) => handleOpenProject(id, 'general')}
                userRole={currentUser.role}
              />
            )}

            {/* Quote Calculator View */}
            {currentTab === 'quote' && (
              <QuoteCalculator />
            )}

            {/* Retefuente Calculator View */}
            {currentTab === 'retefuente' && (
              <RetefuenteCalculator />
            )}

            {/* Personnel Management View */}
            {currentTab === 'personnel' && (
              <PersonnelManagement 
                personnel={personnel}
                userRole={currentUser.role}
                onSave={async (item) => {
                  await saveItem('personnel', item);
                  await loadData();
                }}
                onDelete={async (id) => {
                  if (await window.confirmDialog('¿Estás seguro de eliminar a esta persona del personal?')) {
                    await deleteItem('personnel', id);
                    await loadData();
                  }
                }}
              />
            )}

            {/* Total Adjustments View */}
            {currentTab === 'adjustments' && (
              <TotalAdjustments 
                projects={projects}
                personnel={personnel}
                transactions={transactions}
                userRole={currentUser.role}
                onAddTransaction={handleAddManualTransaction}
                onNavigateToProject={(id) => handleOpenProject(id, 'budget')}
                onNavigateToLedger={() => setTab('ledger')}
              />
            )}

            {/* Saldos y Control de Chequeras (Solo Super Admin) */}
            {currentTab === 'chequeras' && currentUser.role === 'admin' && (
              <ChequerasManager 
                transactions={transactions}
                projects={projects}
                personnel={personnel}
                currentUser={currentUser}
                onAddTransaction={handleAddManualTransaction}
                onUpdateTransaction={handleUpdateTransaction}
                onNavigateToProject={(id) => handleOpenProject(id, 'general')}
              />
            )}

            {/* API & System Settings View */}
            {currentTab === 'settings' && currentUser.role === 'admin' && (
              <ApiSettings 
                quickSwitcherEnabled={quickSwitcherEnabled}
                onToggleQuickSwitcher={handleToggleQuickSwitcher}
                theme={theme}
                onToggleTheme={handleToggleTheme}
              />
            )}
          </>
        )}
      </main>

      {/* FLOATING PROJECT QUICK SWITCHER */}
      {currentUser && !isSeller && (
        <FloatingProjectSwitcher 
          projects={isClient ? clientProjects : projects}
          onSelectProject={(id) => handleOpenProject(id, 'general')}
          currentProjectId={selectedProjectId}
          enabled={quickSwitcherEnabled}
        />
      )}

      {/* NEW PROJECT CREATION FORM MODAL */}
      {showProjectForm && (
        <ProjectForm 
          onClose={() => setShowProjectForm(false)}
          onSave={(newProject) => handleSaveProject(newProject, { rethrow: true, keepModalOpen: true, silent: true })}
        />
      )}

      {/* SECURITY LOCK SCREEN FOR INACTIVITY */}
      {isLocked && currentUser && (
        <LockScreen 
          currentUser={currentUser}
          onUnlock={() => setIsLocked(false)}
          onLogout={handleLogout}
        />
      )}

      {/* Toast notifications */}
      <div style={{
        position: 'fixed',
        top: '20px',
        right: '20px',
        zIndex: 10000000,
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
        maxWidth: '350px',
        width: '90%'
      }}>
        {toasts.map(toast => {
          let bgColor = 'rgba(15, 23, 42, 0.9)';
          let borderColor = 'rgba(255, 255, 255, 0.1)';
          let iconColor = 'var(--primary-cyan)';
          let icon = 'ℹ️';

          if (toast.type === 'success') {
            bgColor = 'rgba(16, 185, 129, 0.15)';
            borderColor = 'rgba(16, 185, 129, 0.3)';
            iconColor = '#34d399';
            icon = '✅';
          } else if (toast.type === 'error') {
            bgColor = 'rgba(244, 63, 94, 0.15)';
            borderColor = 'rgba(244, 63, 94, 0.3)';
            iconColor = '#fda4af';
            icon = '⚠️';
          }

          return (
            <div 
              key={toast.id} 
              className="glass-panel"
              style={{
                background: bgColor,
                borderColor: borderColor,
                padding: '12px 16px',
                borderRadius: '10px',
                boxShadow: '0 10px 25px rgba(0,0,0,0.3)',
                display: 'flex',
                alignItems: 'center',
                gap: '12px',
                animation: 'slideIn 0.3s ease-out forwards',
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <span style={{ fontSize: '1.2rem', color: iconColor }}>{icon}</span>
              <div style={{ flex: 1, fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', lineHeight: '1.4' }}>
                {toast.message}
              </div>
              <button 
                onClick={() => setToasts(prev => prev.filter(t => t.id !== toast.id))}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  padding: '2px',
                  display: 'inline-flex',
                  alignItems: 'center'
                }}
              >
                ✕
              </button>
            </div>
          );
        })}
      </div>

      {/* Custom Confirm Dialog Modal */}
      {confirmData && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(15, 23, 42, 0.75)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          zIndex: 999999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          boxSizing: 'border-box'
        }}>
          <div className="glass-panel" style={{
            maxWidth: '420px',
            width: '100%',
            padding: '25px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            animation: 'modalFadeIn 0.25s cubic-bezier(0.34, 1.56, 0.64, 1) forwards'
          }}>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '1.15rem', display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)' }}>
              ⚠️ Confirmación Requerida
            </h3>
            <p style={{ margin: '0 0 20px 0', fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
              {confirmData.message}
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button 
                className="btn btn-secondary" 
                onClick={() => confirmData.resolve(false)}
                style={{ padding: '8px 16px', fontSize: '0.85rem' }}
              >
                Cancelar
              </button>
              <button 
                className="btn btn-primary" 
                onClick={() => confirmData.resolve(true)}
                style={{ padding: '8px 20px', fontSize: '0.85rem' }}
              >
                Aceptar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GLOBAL LOADING SPINNER OVERLAY */}
      {isGlobalLoading && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(11, 15, 25, 0.75)',
          backdropFilter: 'blur(4px)',
          WebkitBackdropFilter: 'blur(4px)',
          zIndex: 9999999,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center'
        }}>
          <svg width="50" height="50" viewBox="0 0 50 50" style={{ animation: 'spin 1s linear infinite' }}>
            <circle cx="25" cy="25" r="20" fill="none" stroke="var(--primary-cyan)" strokeWidth="4" strokeDasharray="31.4 31.4" />
          </svg>
          <span style={{ color: 'var(--text-primary)', marginTop: '15px', fontWeight: 600, fontSize: '1.1rem', letterSpacing: '0.5px' }}>
            Procesando...
          </span>
        </div>
      )}

      <style>{`
        @keyframes slideIn {
          from { transform: translateX(120%); opacity: 0; }
          to { transform: translateX(0); opacity: 1; }
        }
        @keyframes modalFadeIn {
          from { transform: scale(0.9); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
      `}</style>
    </div>
  );
}
