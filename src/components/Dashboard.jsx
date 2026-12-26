import React, { useState, useMemo } from 'react';
import { 
  DollarSign, 
  HardHat, 
  TrendingUp, 
  TrendingDown, 
  AlertTriangle, 
  ArrowUpRight, 
  ArrowDownRight, 
  Calendar, 
  Filter, 
  RotateCcw, 
  ShieldCheck, 
  PieChart as PieChartIcon, 
  Briefcase, 
  Percent, 
  Activity,
  Layers,
  ChevronDown
} from 'lucide-react';

export default function Dashboard({ projects = [], transactions = [], currentUser, onViewProject }) {
  const isAdmin = currentUser?.role === 'admin';

  // --- Date and Filter Options ---
  const currentYear = new Date().getFullYear();
  const currentMonth = (new Date().getMonth() + 1).toString().padStart(2, '0');

  // Filter states
  const [selectedYear, setSelectedYear] = useState(currentYear.toString());
  const [selectedMonth, setSelectedMonth] = useState('all'); // 'all' or '01'..'12'
  const [selectedProjectId, setSelectedProjectId] = useState('all'); // 'all' or project.id
  const [activeTabAdmin, setActiveTabAdmin] = useState('financial'); // 'financial' | 'projects' | 'alerts'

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

  // Available years dynamically extracted from transactions and projects
  const availableYears = useMemo(() => {
    const yearsSet = new Set([currentYear.toString()]);
    transactions.forEach(t => {
      if (t.date) {
        const y = t.date.split('-')[0];
        if (y && y.length === 4) yearsSet.add(y);
      }
    });
    projects.forEach(p => {
      if (p.createdAt) {
        const y = p.createdAt.split('-')[0];
        if (y && y.length === 4) yearsSet.add(y);
      }
      p.paymentPlan?.forEach(pay => {
        if (pay.dueDate) {
          const y = pay.dueDate.split('-')[0];
          if (y && y.length === 4) yearsSet.add(y);
        }
        pay.payments?.forEach(pym => {
          if (pym.date) {
            const y = pym.date.split('-')[0];
            if (y && y.length === 4) yearsSet.add(y);
          }
        });
      });
    });
    return Array.from(yearsSet).sort((a, b) => b - a);
  }, [transactions, projects, currentYear]);

  // Currency Formatter
  const formatCurrency = (value) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(value || 0);
  };

  // Helper to extract payments from all projects with proper metadata
  const allRecordedClientPayments = useMemo(() => {
    const list = [];
    projects.forEach(p => {
      (p.paymentPlan || []).forEach(pay => {
        if (pay.payments && Array.isArray(pay.payments) && pay.payments.length > 0) {
          pay.payments.forEach(pym => {
            list.push({
              id: pym.id || `p_${Date.now()}`,
              projectId: p.id,
              projectName: p.name,
              clientName: p.clientName,
              milestoneId: pay.id,
              milestoneName: pay.name,
              amount: Number(pym.amount) || 0,
              date: pym.date || pay.paidDate || pay.dueDate || '',
              method: pym.method || 'Transferencia',
              chequera: pym.chequera || ''
            });
          });
        } else if (pay.status === 'paid' && pay.amount) {
          list.push({
            id: `legacy_${pay.id}`,
            projectId: p.id,
            projectName: p.name,
            clientName: p.clientName,
            milestoneId: pay.id,
            milestoneName: pay.name,
            amount: Number(pay.amount) || 0,
            date: pay.paidDate || pay.dueDate || '',
            method: 'Transferencia',
            chequera: ''
          });
        }
      });
    });
    return list;
  }, [projects]);

  // Filter Client Payments based on Year, Month and Project
  const filteredIncomePayments = useMemo(() => {
    return allRecordedClientPayments.filter(pay => {
      if (selectedProjectId !== 'all' && pay.projectId !== selectedProjectId) return false;
      if (!pay.date) return false;
      const [y, m] = pay.date.split('-');
      if (selectedYear !== 'all' && y !== selectedYear) return false;
      if (selectedMonth !== 'all' && m !== selectedMonth) return false;
      return true;
    });
  }, [allRecordedClientPayments, selectedYear, selectedMonth, selectedProjectId]);

  // Filter Expense Transactions based on Year, Month and Project
  const filteredExpenseTransactions = useMemo(() => {
    return transactions.filter(t => {
      if (t.type !== 'expense') return false;
      if (selectedProjectId !== 'all' && t.projectId !== selectedProjectId) return false;
      if (!t.date) return false;
      const [y, m] = t.date.split('-');
      if (selectedYear !== 'all' && y !== selectedYear) return false;
      if (selectedMonth !== 'all' && m !== selectedMonth) return false;
      return true;
    });
  }, [transactions, selectedYear, selectedMonth, selectedProjectId]);

  // --- Financial Calculations with Filters applied ---
  const totalFilteredIncome = useMemo(() => {
    return filteredIncomePayments.reduce((sum, p) => sum + p.amount, 0);
  }, [filteredIncomePayments]);

  const totalFilteredExpenses = useMemo(() => {
    return filteredExpenseTransactions.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
  }, [filteredExpenseTransactions]);

  // Net Profit / Ganancia Neta
  const filteredNetProfit = totalFilteredIncome - totalFilteredExpenses;
  
  // Profit Margin / Margen de Ganancia (%)
  const profitMargin = totalFilteredIncome > 0 
    ? ((filteredNetProfit / totalFilteredIncome) * 100) 
    : (totalFilteredExpenses > 0 ? -100 : 0);

  // Overall Project Scope (Presupuesto total contratado según filtro de proyecto)
  const scopedProjects = useMemo(() => {
    if (selectedProjectId === 'all') return projects;
    return projects.filter(p => p.id === selectedProjectId);
  }, [projects, selectedProjectId]);

  const totalBudgetScoped = useMemo(() => {
    return scopedProjects.reduce((sum, p) => sum + (Number(p.totalCost) || 0), 0);
  }, [scopedProjects]);

  // Overall Historical Paid for Scoped Projects
  const totalPaidHistoricalScoped = useMemo(() => {
    return scopedProjects.reduce((sum, p) => {
      const paidInP = (p.paymentPlan || []).reduce((s, pay) => {
        const paidHito = pay.payments && pay.payments.length > 0
          ? pay.payments.reduce((acc, pym) => acc + (Number(pym.amount) || 0), 0)
          : (pay.status === 'paid' ? Number(pay.amount) || 0 : 0);
        return s + paidHito;
      }, 0);
      return sum + paidInP;
    }, 0);
  }, [scopedProjects]);

  const pendingBalanceHistorical = Math.max(0, totalBudgetScoped - totalPaidHistoricalScoped);

  // Status Metrics
  const activeWorks = scopedProjects.filter(p => p.progress > 0 && p.progress < 100).length;
  const projectedWorks = scopedProjects.filter(p => p.progress === 0).length;
  const closingWorks = scopedProjects.filter(p => p.progress >= 85 && p.progress < 100).length;
  const completedWorks = scopedProjects.filter(p => p.progress === 100).length;

  // Monthly breakdown for selected Year (for Chart & Profit History)
  const monthlyBreakdown = useMemo(() => {
    const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const targetYear = selectedYear === 'all' ? currentYear.toString() : selectedYear;

    return months.map((monthName, idx) => {
      const monthNum = (idx + 1).toString().padStart(2, '0');

      // Income in this month
      const monthIncome = allRecordedClientPayments
        .filter(pay => {
          if (selectedProjectId !== 'all' && pay.projectId !== selectedProjectId) return false;
          if (!pay.date) return false;
          const [y, m] = pay.date.split('-');
          return y === targetYear && m === monthNum;
        })
        .reduce((sum, p) => sum + p.amount, 0);

      // Expense in this month
      const monthExpense = transactions
        .filter(t => {
          if (t.type !== 'expense') return false;
          if (selectedProjectId !== 'all' && t.projectId !== selectedProjectId) return false;
          if (!t.date) return false;
          const [y, m] = t.date.split('-');
          return y === targetYear && m === monthNum;
        })
        .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

      const monthProfit = monthIncome - monthExpense;
      const margin = monthIncome > 0 ? ((monthProfit / monthIncome) * 100) : (monthExpense > 0 ? -100 : 0);

      return {
        monthIndex: idx,
        monthNum,
        monthName,
        income: monthIncome,
        expense: monthExpense,
        profit: monthProfit,
        margin
      };
    });
  }, [allRecordedClientPayments, transactions, selectedYear, selectedProjectId, currentYear]);

  // Overdue and upcoming payments check (global/scoped)
  const pendingMilestones = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const list = [];

    scopedProjects.forEach(p => {
      (p.paymentPlan || []).forEach(pay => {
        const totalPaidForHito = pay.payments && pay.payments.length > 0
          ? pay.payments.reduce((s, pym) => s + (Number(pym.amount) || 0), 0)
          : (pay.status === 'paid' ? Number(pay.amount) || 0 : 0);
        const remainingAmount = (Number(pay.amount) || 0) - totalPaidForHito;

        if (remainingAmount > 0 && pay.dueDate) {
          const due = new Date(pay.dueDate);
          due.setHours(0, 0, 0, 0);
          const diff = Math.ceil((due - today) / (1000 * 60 * 60 * 24));

          if (diff < 0) {
            list.push({
              projectName: p.name,
              projectId: p.id,
              milestoneName: pay.name,
              amount: remainingAmount,
              dueDate: pay.dueDate,
              type: 'overdue',
              days: Math.abs(diff)
            });
          } else if (diff === 0) {
            list.push({
              projectName: p.name,
              projectId: p.id,
              milestoneName: pay.name,
              amount: remainingAmount,
              dueDate: pay.dueDate,
              type: 'today',
              days: 0
            });
          } else if (diff <= 15) {
            list.push({
              projectName: p.name,
              projectId: p.id,
              milestoneName: pay.name,
              amount: remainingAmount,
              dueDate: pay.dueDate,
              type: 'upcoming',
              days: diff
            });
          }
        }
      });
    });

    return list.sort((a, b) => {
      if (a.type === 'overdue' && b.type !== 'overdue') return -1;
      if (b.type === 'overdue' && a.type !== 'overdue') return 1;
      return a.days - b.days;
    });
  }, [scopedProjects]);

  // Alert config
  const getAlertConfig = (type, days, date) => {
    switch (type) {
      case 'overdue':
        return {
          bg: 'rgba(244, 63, 94, 0.08)',
          border: '1px solid rgba(244, 63, 94, 0.25)',
          color: 'var(--primary-red)',
          badge: `Venció hace ${days} días`,
          date
        };
      case 'today':
        return {
          bg: 'rgba(245, 158, 11, 0.08)',
          border: '1px solid rgba(245, 158, 11, 0.25)',
          color: 'var(--primary-orange)',
          badge: 'Vence hoy',
          date
        };
      case 'upcoming':
        return {
          bg: 'rgba(6, 182, 212, 0.08)',
          border: '1px solid rgba(6, 182, 212, 0.25)',
          color: 'var(--primary-cyan)',
          badge: `Vence en ${days} días`,
          date
        };
      default:
        return { bg: 'transparent', border: 'none', color: 'inherit', badge: '', date };
    }
  };

  // Reset Filters
  const handleResetFilters = () => {
    setSelectedYear(currentYear.toString());
    setSelectedMonth('all');
    setSelectedProjectId('all');
  };

  const isFilterActive = selectedMonth !== 'all' || selectedProjectId !== 'all' || selectedYear !== currentYear.toString();

  // Active filter label description
  const activeFilterLabel = useMemo(() => {
    const parts = [];
    if (selectedMonth !== 'all') {
      const found = monthsList.find(m => m.value === selectedMonth);
      if (found) parts.push(found.label);
    }
    if (selectedYear !== 'all') parts.push(selectedYear);
    if (selectedProjectId !== 'all') {
      const p = projects.find(proj => proj.id === selectedProjectId);
      if (p) parts.push(`Obra: ${p.name}`);
    }
    return parts.length > 0 ? parts.join(' • ') : `Periodo Anual ${currentYear} (Todas las obras)`;
  }, [selectedMonth, selectedYear, selectedProjectId, projects, currentYear]);

  // Render SVG Charts
  const renderProfitChart = () => {
    const data = monthlyBreakdown;
    const chartHeight = 170;
    const barWidth = 14;
    const gap = 20;
    const chartWidth = Math.max(550, data.length * (barWidth * 2 + gap) + 70);
    const maxVal = Math.max(
      ...data.map(d => Math.max(d.income, d.expense)),
      20000000
    );

    return (
      <svg viewBox={`0 0 ${chartWidth} ${chartHeight + 45}`} width="100%" height="220" style={{ overflow: 'visible', minWidth: `${chartWidth}px` }}>
        {/* Y-axis gridlines */}
        {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
          const y = chartHeight - ratio * chartHeight + 15;
          return (
            <g key={i}>
              <line x1="50" y1={y} x2={chartWidth} y2={y} stroke="rgba(255,255,255,0.06)" strokeDasharray="3" />
              <text x="44" y={y + 4} fill="var(--text-muted)" fontSize="9" textAnchor="end">
                {formatCurrency(ratio * maxVal / 1000000)}M
              </text>
            </g>
          );
        })}

        {/* X Axis */}
        <line x1="50" y1={chartHeight + 15} x2={chartWidth} y2={chartHeight + 15} stroke="rgba(255,255,255,0.15)" />

        {/* Bars */}
        {data.map((item, idx) => {
          const x = 60 + idx * (barWidth * 2 + gap);
          const incH = maxVal > 0 ? (item.income / maxVal) * chartHeight : 0;
          const expH = maxVal > 0 ? (item.expense / maxVal) * chartHeight : 0;
          const isSelected = selectedMonth === item.monthNum;

          return (
            <g 
              key={idx} 
              style={{ cursor: 'pointer' }} 
              onClick={() => setSelectedMonth(selectedMonth === item.monthNum ? 'all' : item.monthNum)}
            >
              {/* Highlight background if this month is filtered */}
              {isSelected && (
                <rect 
                  x={x - 4} 
                  y="5" 
                  width={barWidth * 2 + 8} 
                  height={chartHeight + 25} 
                  fill="rgba(6, 182, 212, 0.12)" 
                  rx="6" 
                />
              )}

              {/* Income bar (Green/Teal) */}
              <rect
                x={x}
                y={chartHeight - incH + 15}
                width={barWidth}
                height={Math.max(incH, item.income > 0 ? 3 : 0)}
                fill="url(#incomeBarGrad)"
                rx="3"
              />

              {/* Expense bar (Red/Rose) */}
              <rect
                x={x + barWidth + 3}
                y={chartHeight - expH + 15}
                width={barWidth}
                height={Math.max(expH, item.expense > 0 ? 3 : 0)}
                fill="url(#expenseBarGrad)"
                rx="3"
              />

              {/* Tooltip */}
              <title>{`${item.monthName} ${selectedYear}:\nIngresos: ${formatCurrency(item.income)}\nGastos: ${formatCurrency(item.expense)}\nGanancia Neta: ${formatCurrency(item.profit)} (${item.margin.toFixed(1)}%)`}</title>

              {/* Month label */}
              <text 
                x={x + barWidth} 
                y={chartHeight + 32} 
                fill={isSelected ? 'var(--primary-cyan)' : 'var(--text-secondary)'} 
                fontSize="10" 
                fontWeight={isSelected ? 700 : 500}
                textAnchor="middle"
              >
                {item.monthName}
              </text>
            </g>
          );
        })}

        <defs>
          <linearGradient id="incomeBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#059669" stopOpacity="0.8" />
          </linearGradient>
          <linearGradient id="expenseBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f43f5e" />
            <stop offset="100%" stopColor="#be123c" stopOpacity="0.8" />
          </linearGradient>
        </defs>
      </svg>
    );
  };

  return (
    <div className="dashboard-view animate-fade-in" style={{ paddingBottom: '40px' }}>
      
      {/* Top Header & Admin Badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '15px', marginBottom: '20px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 style={{ margin: 0, fontSize: '1.75rem', fontWeight: 800 }}>Panel de Control y Ganancias</h1>
            {isAdmin && (
              <span style={{ 
                background: 'linear-gradient(135deg, rgba(255, 109, 0, 0.2), rgba(255, 109, 0, 0.05))',
                border: '1px solid rgba(255, 109, 0, 0.4)',
                color: '#FF6D00',
                padding: '3px 10px',
                borderRadius: '999px',
                fontSize: '0.75rem',
                fontWeight: 700,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px'
              }}>
                <ShieldCheck size={14} /> Vista Administrador
              </span>
            )}
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '6px' }}>
            Balance gerencial consolidado, cobros recibidos, compras y análisis de utilidad neta.
          </p>
        </div>

        {/* Global Reset Filter Button if active */}
        {isFilterActive && (
          <button 
            className="btn btn-secondary"
            onClick={handleResetFilters}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem' }}
          >
            <RotateCcw size={14} /> Restablecer Filtros
          </button>
        )}
      </div>

      {/* FILTER CONTROLS BAR (Mes, Año, Obra) */}
      <div className="glass-panel" style={{ 
        padding: '16px 20px', 
        marginBottom: '25px', 
        borderRadius: '16px',
        border: '1px solid var(--border-glass)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '15px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--text-primary)', fontWeight: 600 }}>
          <Filter size={18} style={{ color: 'var(--primary-cyan)' }} />
          <span>Filtros Gerenciales:</span>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', flex: 1, justifyContent: 'flex-end' }}>
          
          {/* Year selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Año:</span>
            <select
              className="form-control"
              style={{ width: 'auto', padding: '6px 12px', fontSize: '0.85rem', fontWeight: 600 }}
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
            >
              {availableYears.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
              <option value="all">Todos los años</option>
            </select>
          </div>

          {/* Month selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Mes:</span>
            <select
              className="form-control"
              style={{ width: 'auto', padding: '6px 12px', fontSize: '0.85rem', fontWeight: 600 }}
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
            >
              {monthsList.map(m => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </div>

          {/* Project selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Obra:</span>
            <select
              className="form-control"
              style={{ maxWidth: '240px', padding: '6px 12px', fontSize: '0.85rem', fontWeight: 600 }}
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
            >
              <option value="all">🏢 Todas las obras ({projects.length})</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>

        </div>
      </div>

      {/* FILTER ACTIVE PILL BADGE */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
        <Calendar size={15} style={{ color: 'var(--primary-cyan)' }} />
        <span>Mostrando datos de: <strong style={{ color: 'var(--text-primary)' }}>{activeFilterLabel}</strong></span>
        {isFilterActive && (
          <span style={{ background: 'rgba(6, 182, 212, 0.1)', color: 'var(--primary-cyan)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>
            Filtro aplicado
          </span>
        )}
      </div>

      {/* PRIMARY METRICS: Ganancias, Ingresos, Gastos y Margen */}
      <div className="metrics-grid" style={{ marginBottom: '25px' }}>
        
        {/* Ganancia Neta / Utilidad en el Periodo */}
        <div className="glass-panel metric-card" style={{ 
          background: filteredNetProfit >= 0 
            ? 'linear-gradient(135deg, rgba(16, 185, 129, 0.08), rgba(255, 255, 255, 0.02))' 
            : 'linear-gradient(135deg, rgba(244, 63, 94, 0.08), rgba(255, 255, 255, 0.02))',
          border: filteredNetProfit >= 0 ? '1px solid rgba(16, 185, 129, 0.3)' : '1px solid rgba(244, 63, 94, 0.3)'
        }}>
          <div className="metric-info">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
              Utilidad / Ganancia Neta
            </h3>
            <div 
              className="metric-value" 
              style={{ color: filteredNetProfit >= 0 ? '#10b981' : '#f43f5e', fontWeight: 800 }} 
              title={formatCurrency(filteredNetProfit)}
            >
              {formatCurrency(filteredNetProfit)}
            </div>
            <div style={{ fontSize: '0.75rem', marginTop: '4px', color: filteredNetProfit >= 0 ? '#10b981' : '#f43f5e', fontWeight: 600 }}>
              {filteredNetProfit >= 0 ? '▲ Ganancia positiva' : '▼ Saldo en déficit'}
            </div>
          </div>
          <div className="metric-icon" style={{ 
            background: filteredNetProfit >= 0 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(244, 63, 94, 0.15)',
            color: filteredNetProfit >= 0 ? '#10b981' : '#f43f5e'
          }}>
            {filteredNetProfit >= 0 ? <TrendingUp size={22} /> : <TrendingDown size={22} />}
          </div>
        </div>

        {/* Ingresos Recibidos en Periodo */}
        <div className="glass-panel metric-card">
          <div className="metric-info">
            <h3>Cobros Recibidos (Ingresos)</h3>
            <div className="metric-value" style={{ color: 'var(--primary-teal)' }} title={formatCurrency(totalFilteredIncome)}>
              {formatCurrency(totalFilteredIncome)}
            </div>
            <div style={{ fontSize: '0.75rem', marginTop: '4px', color: 'var(--text-secondary)' }}>
              {filteredIncomePayments.length} comprobante(s) recaudado(s)
            </div>
          </div>
          <div className="metric-icon green">
            <ArrowUpRight size={22} />
          </div>
        </div>

        {/* Gastos y Compras en Periodo */}
        <div className="glass-panel metric-card">
          <div className="metric-info">
            <h3>Egresos y Compras (Costos)</h3>
            <div className="metric-value" style={{ color: 'var(--primary-red)' }} title={formatCurrency(totalFilteredExpenses)}>
              {formatCurrency(totalFilteredExpenses)}
            </div>
            <div style={{ fontSize: '0.75rem', marginTop: '4px', color: 'var(--text-secondary)' }}>
              {filteredExpenseTransactions.length} gasto(s) y compras
            </div>
          </div>
          <div className="metric-icon red">
            <ArrowDownRight size={22} />
          </div>
        </div>

        {/* Margen Operativo / Rentabilidad */}
        <div className="glass-panel metric-card">
          <div className="metric-info">
            <h3>Margen de Rentabilidad</h3>
            <div 
              className="metric-value" 
              style={{ color: profitMargin >= 15 ? 'var(--primary-teal)' : profitMargin >= 0 ? 'var(--primary-cyan)' : 'var(--primary-red)' }} 
              title={`${profitMargin.toFixed(1)}%`}
            >
              {profitMargin.toFixed(1)}%
            </div>
            <div style={{ fontSize: '0.75rem', marginTop: '4px', color: 'var(--text-secondary)' }}>
              {profitMargin >= 20 ? 'Excelente rendimiento' : profitMargin >= 10 ? 'Margen favorable' : profitMargin >= 0 ? 'Margen ajustado' : 'Sin rentabilidad'}
            </div>
          </div>
          <div className="metric-icon blue">
            <Percent size={22} />
          </div>
        </div>

      </div>

      {/* SECONDARY ROW: Presupuesto Contratado y Saldo por Cobrar */}
      <div className="glass-panel" style={{ 
        padding: '16px 22px', 
        marginBottom: '30px', 
        borderRadius: '14px', 
        display: 'flex', 
        justifyContent: 'space-between', 
        alignItems: 'center', 
        flexWrap: 'wrap', 
        gap: '20px',
        background: 'rgba(255, 255, 255, 0.02)'
      }}>
        <div style={{ minWidth: '150px' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
            Presupuesto Contratado Total
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '3px', color: 'var(--text-primary)' }}>
            {formatCurrency(totalBudgetScoped)}
          </div>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {scopedProjects.length} obra(s) contempladas
          </span>
        </div>

        <div style={{ minWidth: '150px' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
            Total Histórico Cobrado
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '3px', color: 'var(--primary-teal)' }}>
            {formatCurrency(totalPaidHistoricalScoped)}
          </div>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            {totalBudgetScoped > 0 ? ((totalPaidHistoricalScoped / totalBudgetScoped) * 100).toFixed(1) : 0}% recaudado del contrato
          </span>
        </div>

        <div style={{ minWidth: '150px' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
            Cartera / Saldo Pendiente por Cobrar
          </div>
          <div style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: '3px', color: 'var(--primary-orange)' }}>
            {formatCurrency(pendingBalanceHistorical)}
          </div>
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Faltante por recaudar a clientes
          </span>
        </div>

        <div style={{ minWidth: '150px', textAlign: 'right' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600 }}>
            Estado de Obras
          </div>
          <div style={{ fontSize: '0.9rem', fontWeight: 700, marginTop: '4px', display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <span style={{ background: 'rgba(6, 182, 212, 0.15)', color: 'var(--primary-cyan)', padding: '2px 8px', borderRadius: '4px' }}>
              {activeWorks} Activas
            </span>
            <span style={{ background: 'rgba(167, 139, 250, 0.15)', color: '#a78bfa', padding: '2px 8px', borderRadius: '4px' }}>
              {closingWorks} Cierre
            </span>
            <span style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', padding: '2px 8px', borderRadius: '4px' }}>
              {completedWorks} Terminadas
            </span>
          </div>
        </div>
      </div>

      {/* SECTION TABS FOR ADMIN VIEW */}
      <div style={{ display: 'flex', gap: '10px', marginBottom: '20px', borderBottom: '1px solid var(--border-glass)', paddingBottom: '10px' }}>
        <button
          onClick={() => setActiveTabAdmin('financial')}
          style={{
            background: activeTabAdmin === 'financial' ? 'rgba(6, 182, 212, 0.15)' : 'transparent',
            color: activeTabAdmin === 'financial' ? 'var(--primary-cyan)' : 'var(--text-secondary)',
            border: activeTabAdmin === 'financial' ? '1px solid var(--primary-cyan)' : '1px solid transparent',
            padding: '8px 16px',
            borderRadius: '8px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.9rem'
          }}
        >
          <Activity size={16} /> Gráficas de Ganancias y Flujo
        </button>

        <button
          onClick={() => setActiveTabAdmin('projects')}
          style={{
            background: activeTabAdmin === 'projects' ? 'rgba(6, 182, 212, 0.15)' : 'transparent',
            color: activeTabAdmin === 'projects' ? 'var(--primary-cyan)' : 'var(--text-secondary)',
            border: activeTabAdmin === 'projects' ? '1px solid var(--primary-cyan)' : '1px solid transparent',
            padding: '8px 16px',
            borderRadius: '8px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.9rem'
          }}
        >
          <Briefcase size={16} /> Resumen de Rentabilidad por Obra ({scopedProjects.length})
        </button>

        <button
          onClick={() => setActiveTabAdmin('alerts')}
          style={{
            background: activeTabAdmin === 'alerts' ? 'rgba(245, 158, 11, 0.15)' : 'transparent',
            color: activeTabAdmin === 'alerts' ? 'var(--primary-orange)' : 'var(--text-secondary)',
            border: activeTabAdmin === 'alerts' ? '1px solid var(--primary-orange)' : '1px solid transparent',
            padding: '8px 16px',
            borderRadius: '8px',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.9rem'
          }}
        >
          <AlertTriangle size={16} /> Alertas de Cartera ({pendingMilestones.length})
        </button>
      </div>

      {/* TAB 1: FINANCIAL & MONTHLY PROFIT BREAKDOWN */}
      {activeTabAdmin === 'financial' && (
        <div className="grid-2 animate-fade-in">
          
          {/* Main Profit Graph */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '15px', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h3 style={{ fontSize: '1.1rem', margin: 0 }}>Ganancias y Flujo Mensual ({selectedYear})</h3>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Haz clic en un mes para filtrar los datos</span>
              </div>
              <div style={{ display: 'flex', gap: '12px', fontSize: '0.75rem' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '10px', height: '10px', background: '#10b981', borderRadius: '2px' }}></span>Ingresos
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '10px', height: '10px', background: '#f43f5e', borderRadius: '2px' }}></span>Gastos
                </span>
              </div>
            </div>
            
            <div style={{ width: '100%', overflowX: 'auto' }}>
              {renderProfitChart()}
            </div>
          </div>

          {/* Monthly Table Breakdown */}
          <div className="glass-panel" style={{ padding: '22px' }}>
            <h3 style={{ fontSize: '1.1rem', marginBottom: '15px' }}>Tabla Detallada de Ganancias por Mes</h3>
            
            <div style={{ maxHeight: '250px', overflowY: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-glass)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '8px 6px' }}>Mes</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Cobros</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Gastos</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Utilidad</th>
                    <th style={{ padding: '8px 6px', textAlign: 'right' }}>Margen</th>
                  </tr>
                </thead>
                <tbody>
                  {monthlyBreakdown.map((row, idx) => {
                    const isSelected = selectedMonth === row.monthNum;
                    return (
                      <tr 
                        key={idx}
                        onClick={() => setSelectedMonth(selectedMonth === row.monthNum ? 'all' : row.monthNum)}
                        style={{ 
                          borderBottom: '1px solid rgba(255, 255, 255, 0.03)',
                          background: isSelected ? 'rgba(6, 182, 212, 0.1)' : 'transparent',
                          cursor: 'pointer'
                        }}
                      >
                        <td style={{ padding: '8px 6px', fontWeight: isSelected ? 700 : 500 }}>
                          {row.monthName}
                          {isSelected && <span style={{ marginLeft: '4px', color: 'var(--primary-cyan)', fontSize: '0.7rem' }}>●</span>}
                        </td>
                        <td style={{ padding: '8px 6px', textAlign: 'right', color: 'var(--primary-teal)' }}>
                          {formatCurrency(row.income)}
                        </td>
                        <td style={{ padding: '8px 6px', textAlign: 'right', color: 'var(--primary-red)' }}>
                          {formatCurrency(row.expense)}
                        </td>
                        <td style={{ 
                          padding: '8px 6px', 
                          textAlign: 'right', 
                          fontWeight: 700, 
                          color: row.profit >= 0 ? '#10b981' : '#f43f5e' 
                        }}>
                          {formatCurrency(row.profit)}
                        </td>
                        <td style={{ padding: '8px 6px', textAlign: 'right', color: 'var(--text-muted)' }}>
                          {row.income > 0 || row.expense > 0 ? `${row.margin.toFixed(0)}%` : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div style={{ marginTop: '15px', paddingTop: '10px', borderTop: '1px solid var(--border-glass)', display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Total Ganancia del Año {selectedYear}:</span>
              <strong style={{ color: monthlyBreakdown.reduce((s, r) => s + r.profit, 0) >= 0 ? '#10b981' : '#f43f5e' }}>
                {formatCurrency(monthlyBreakdown.reduce((s, r) => s + r.profit, 0))}
              </strong>
            </div>

          </div>

        </div>
      )}

      {/* TAB 2: PROJECTS PROFITABILITY BREAKDOWN */}
      {activeTabAdmin === 'projects' && (
        <div className="glass-panel animate-fade-in" style={{ padding: '22px' }}>
          <h3 style={{ fontSize: '1.1rem', marginBottom: '15px' }}>Rentabilidad Desglosada por Proyecto y Obra</h3>
          
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-glass)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                  <th style={{ padding: '10px 8px' }}>Obra / Proyecto</th>
                  <th style={{ padding: '10px 8px' }}>Cliente</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Presupuesto Total</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Total Cobrado</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Gastos Ejecutados</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>Ganancia Actual</th>
                  <th style={{ padding: '10px 8px', textAlign: 'center' }}>Avance</th>
                  <th style={{ padding: '10px 8px', textAlign: 'center' }}>Acción</th>
                </tr>
              </thead>
              <tbody>
                {scopedProjects.map(proj => {
                  const projPaid = (proj.paymentPlan || []).reduce((s, pay) => {
                    const paidHito = pay.payments && pay.payments.length > 0
                      ? pay.payments.reduce((acc, pym) => acc + (Number(pym.amount) || 0), 0)
                      : (pay.status === 'paid' ? Number(pay.amount) || 0 : 0);
                    return s + paidHito;
                  }, 0);

                  const projExpenses = transactions
                    .filter(t => (t.type === 'expense' || t.type === 'inventory_allocation') && t.projectId === proj.id)
                    .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

                  const projProfit = projPaid - projExpenses;

                  return (
                    <tr key={proj.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.04)' }}>
                      <td style={{ padding: '10px 8px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {proj.name}
                      </td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-secondary)' }}>
                        {proj.clientName}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'right' }}>
                        {formatCurrency(proj.totalCost)}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'right', color: 'var(--primary-teal)', fontWeight: 600 }}>
                        {formatCurrency(projPaid)}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'right', color: 'var(--primary-red)' }}>
                        {formatCurrency(projExpenses)}
                      </td>
                      <td style={{ 
                        padding: '10px 8px', 
                        textAlign: 'right', 
                        fontWeight: 700, 
                        color: projProfit >= 0 ? '#10b981' : '#f43f5e' 
                      }}>
                        {formatCurrency(projProfit)}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                        <span style={{ 
                          fontSize: '0.75rem', 
                          padding: '2px 8px', 
                          borderRadius: '4px',
                          background: proj.progress === 100 ? 'rgba(16, 185, 129, 0.15)' : 'rgba(6, 182, 212, 0.15)',
                          color: proj.progress === 100 ? '#10b981' : 'var(--primary-cyan)',
                          fontWeight: 700
                        }}>
                          {proj.progress}%
                        </span>
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                        <button
                          className="btn btn-secondary"
                          style={{ padding: '4px 8px', fontSize: '0.75rem' }}
                          onClick={() => onViewProject(proj.id)}
                        >
                          Ver Obra
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: ALERTS & OVERDUE REVENUE */}
      {activeTabAdmin === 'alerts' && (
        <div className="glass-panel animate-fade-in" style={{ padding: '22px' }}>
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--primary-orange)', marginBottom: '15px', fontSize: '1.1rem' }}>
            <AlertTriangle size={18} />
            Alertas de Cobro y Vencimientos de Hitos
          </h3>
          
          {pendingMilestones.length === 0 ? (
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', padding: '20px 0', textAlign: 'center' }}>
              ✓ Excelente: No hay cuentas o hitos vencidos para el filtro seleccionado. Facturación y cartera al día.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {pendingMilestones.map((alert, i) => {
                const config = getAlertConfig(alert.type, alert.days, alert.dueDate);
                return (
                  <div key={i} style={{ 
                    display: 'flex', 
                    justifyContent: 'space-between', 
                    alignItems: 'center', 
                    background: config.bg, 
                    border: config.border, 
                    borderRadius: '10px', 
                    padding: '14px 18px',
                    flexWrap: 'wrap',
                    gap: '12px'
                  }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>{alert.projectName}</div>
                      <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span>Hito: <strong>{alert.milestoneName}</strong></span>
                        <span style={{ color: config.color, fontWeight: 700, fontSize: '0.75rem', textTransform: 'uppercase' }}>
                          • {config.badge} ({config.date})
                        </span>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: '15px' }}>
                      <div style={{ fontWeight: 800, fontSize: '1.1rem', color: config.color }}>
                        {formatCurrency(alert.amount)}
                      </div>
                      <button
                        className="btn btn-secondary"
                        style={{ fontSize: '0.8rem', padding: '6px 12px' }}
                        onClick={() => onViewProject(alert.projectId)}
                      >
                        Ir a obra y cobrar
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

    </div>
  );
}