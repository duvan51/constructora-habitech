import React, { useState, useEffect, useRef } from 'react';
import { X, Save, Hammer, MapPin, DollarSign, User, Plus, Trash2, Calendar, CreditCard, Loader2, CheckCircle2, XCircle, RefreshCw } from 'lucide-react';
import MapSelector from './MapSelector';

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
  
  // Default fallback if dates are not valid or missing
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

export default function ProjectForm({ project, onClose, onSave }) {
  const isEdit = !!project;
  const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'success' | 'error'
  const [saveError, setSaveError] = useState('');
  const modalBodyRef = useRef(null);

  const [formData, setFormData] = useState(() => {
    const cost = project?.totalCost || 0;
    const sDate = project?.startDate || new Date().toISOString().split('T')[0];
    const eDate = project?.endDate || '';
    return {
      id: project?.id || `proj_${new Date().getTime()}`,
      name: project?.name || '',
      clientName: project?.clientName || '',
      clientDocumentId: project?.clientDocumentId || '',
      clientPhone: project?.clientPhone || '',
      clientEmail: project?.clientEmail || '',
      location: project?.location || { lat: 6.2518, lng: -75.5636, address: 'Medellín, Colombia' },
      status: project?.status || 'planning',
      totalCost: cost,
      startDate: sDate,
      endDate: eDate,
      progress: project?.progress || 0,
      budgetItems: project?.budgetItems || [],
      // Initialize with existing plan or a blank slate
      paymentPlan: project?.paymentPlan || [
        { id: 'p1', name: 'Cuota Inicial / Firma Contrato', percentage: 30, amount: Math.round(cost * 0.3), dueDate: sDate, status: 'pending', paidDate: null },
        { id: 'p2', name: 'Hito de Avance Medio (50% Obra)', percentage: 40, amount: Math.round(cost * 0.4), dueDate: '', status: 'pending', paidDate: null },
        { id: 'p3', name: 'Entrega y Firmas Finales', percentage: 30, amount: Math.round(cost * 0.3), dueDate: eDate, status: 'pending', paidDate: null }
      ],
      managerName: project?.managerName || '',
      managerPhone: project?.managerPhone || '',
      phases: project?.phases?.length > 0 ? project.phases : generateDefaultPhases(sDate, eDate),
      contacts: project?.contacts || [],
      notes: project?.notes || []
    };
  });

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    
    if (name === 'totalCost') {
      const cost = parseFloat(value) || 0;
      setFormData(prev => ({
        ...prev,
        totalCost: cost,
        // Automatically recalculate amounts for all milestones
        paymentPlan: prev.paymentPlan.map(p => ({
          ...p,
          amount: Math.round((cost * p.percentage) / 100)
        }))
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: name === 'progress' ? parseFloat(value) || 0 : value
      }));
    }
  };

  const handleLocationChange = (loc) => {
    setFormData(prev => ({ 
      ...prev, 
      location: {
        ...loc,
        customAddress: prev.location?.customAddress || ''
      } 
    }));
  };

  useEffect(() => {
    if (formData.phases.length === 3 && formData.startDate && formData.endDate) {
      const namesMatch = formData.phases[0].name === 'Obra Gris' && 
                         formData.phases[1].name === 'Obra Blanca' && 
                         formData.phases[2].name === 'Terminados';
      if (namesMatch) {
         const newPhases = generateDefaultPhases(formData.startDate, formData.endDate);
         const updatedPhases = newPhases.map((np, i) => ({
             ...np,
             id: formData.phases[i].id,
             progress: formData.phases[i].progress
         }));
         
         const needsUpdate = updatedPhases.some((np, i) => np.startDate !== formData.phases[i].startDate || np.endDate !== formData.phases[i].endDate);
         if (needsUpdate) {
            setFormData(prev => ({ ...prev, phases: updatedPhases }));
         }
      }
    }
  }, [formData.startDate, formData.endDate]);

  // Payment Plan Management Actions
  const handleAddMilestone = () => {
    setFormData(prev => {
      const newId = `p_${new Date().getTime()}`;
      return {
        ...prev,
        paymentPlan: [
          ...prev.paymentPlan,
          {
            id: newId,
            name: '',
            percentage: 0,
            amount: 0,
            dueDate: '',
            status: 'pending',
            paidDate: null
          }
        ]
      };
    });
  };

  const handleRemoveMilestone = (id) => {
    setFormData(prev => ({
      ...prev,
      paymentPlan: prev.paymentPlan.filter(p => p.id !== id)
    }));
  };

  const handleMilestoneChange = (id, field, value) => {
    setFormData(prev => {
      const updatedPlan = prev.paymentPlan.map(p => {
        if (p.id === id) {
          const updated = { ...p };
          if (field === 'percentage') {
            const pct = parseFloat(value) || 0;
            updated.percentage = pct;
            updated.amount = Math.round((prev.totalCost * pct) / 100);
          } else if (field === 'amount') {
            const amt = parseFloat(value) || 0;
            updated.amount = amt;
            updated.percentage = prev.totalCost > 0 ? parseFloat(((amt / prev.totalCost) * 100).toFixed(2)) : 0;
          } else {
            updated[field] = value;
          }
          return updated;
        }
        return p;
      });
      return { ...prev, paymentPlan: updatedPlan };
    });
  };

  // Phase Management Actions
  const handleAddPhase = () => {
    setFormData(prev => ({
      ...prev,
      phases: [
        ...prev.phases,
        { id: `phase_${new Date().getTime()}`, name: '', startDate: '', endDate: '', progress: 0 }
      ]
    }));
  };

  const handleRemovePhase = (id) => {
    setFormData(prev => ({
      ...prev,
      phases: prev.phases.filter(p => p.id !== id)
    }));
  };

  const handlePhaseChange = (id, field, value) => {
    setFormData(prev => ({
      ...prev,
      phases: prev.phases.map(p => {
        if (p.id === id) {
          return { ...p, [field]: field === 'progress' ? (parseFloat(value) || 0) : value };
        }
        return p;
      })
    }));
  };

  // Calculate sum of plan percentages and amounts
  const totalPercentage = formData.paymentPlan.reduce((sum, p) => sum + (parseFloat(p.percentage) || 0), 0);
  const totalAmount = formData.paymentPlan.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0);
  const isPlanValid = Math.abs(totalPercentage - 100) < 0.1 || totalAmount === formData.totalCost;

  const formatCurrency = (value) => {
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      minimumFractionDigits: 0
    }).format(value);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saveStatus === 'saving' || saveStatus === 'success') return;
    
    if (!formData.name.trim()) {
      alert('Por favor ingresa el nombre de la obra.');
      return;
    }
    if (!formData.clientName.trim()) {
      alert('Por favor ingresa el nombre del cliente.');
      return;
    }
    if (formData.totalCost <= 0) {
      alert('Por favor ingresa un costo total válido mayor a 0.');
      return;
    }

    // Percentage check
    if (!isPlanValid) {
      const proceed = await window.confirmDialog(`⚠️ Advertencia: El plan de pagos no cubre el 100% del proyecto (suma de porcentajes: ${totalPercentage.toFixed(2)}%, suma de montos: ${formatCurrency(totalAmount)} de ${formatCurrency(formData.totalCost)}).\n\n¿Deseas guardar de todas formas?`);
      if (!proceed) return;
    }

    // Check if any milestone lacks a name
    const hasEmptyName = formData.paymentPlan.some(p => !p.name.trim());
    if (hasEmptyName) {
      alert('Por favor ingresa una descripción o nombre para todos los hitos de pago.');
      return;
    }

    let updatedFormData = { ...formData };

    // Auto-calculate physical progress from phases if phases exist
    if (updatedFormData.phases && updatedFormData.phases.length > 0) {
      const totalPhaseProg = updatedFormData.phases.reduce((sum, p) => sum + (Number(p.progress) || 0), 0);
      const calculatedProg = Math.round(totalPhaseProg / updatedFormData.phases.length);
      // If user hasn't explicitly set a different progress or if phases changed
      if (calculatedProg > 0 || updatedFormData.progress === 0) {
        updatedFormData.progress = calculatedProg;
      }
    }

    // Auto-align status if marked in active/avance
    if (updatedFormData.status === 'active' && updatedFormData.progress === 0) {
      updatedFormData.progress = 5;
    } else if (updatedFormData.status === 'completed') {
      updatedFormData.progress = 100;
    } else if (updatedFormData.progress === 100 && updatedFormData.status !== 'completed') {
      updatedFormData.status = 'completed';
    } else if (updatedFormData.progress > 0 && updatedFormData.status === 'planning') {
      updatedFormData.status = 'active';
    }

    // Default budget category seeding if empty
    if (updatedFormData.budgetItems.length === 0) {
      const c = formData.totalCost;
      const now = Date.now();
      updatedFormData.budgetItems = [
        { id: `bi_${now}_1`, name: 'Materiales Generales', estimated: Math.round(c * 0.4), actual: 0, category: 'materials' },
        { id: `bi_${now}_2`, name: 'Mano de Obra Estimada', estimated: Math.round(c * 0.35), actual: 0, category: 'labor' },
        { id: `bi_${now}_3`, name: 'Licencias y Curaduría', estimated: Math.round(c * 0.08), actual: 0, category: 'permits' },
        { id: `bi_${now}_4`, name: 'Otros Imprevistos', estimated: Math.round(c * 0.17), actual: 0, category: 'materials' }
      ];
    }

    setSaveStatus('saving');
    setSaveError('');

    try {
      await onSave(updatedFormData);
      setSaveStatus('success');
      window.showToast?.(
        isEdit
          ? `Proyecto "${updatedFormData.name}" actualizado correctamente`
          : `Proyecto "${updatedFormData.name}" creado correctamente`,
        'success'
      );
      setTimeout(() => {
        onClose();
      }, 1300);
    } catch (err) {
      console.error('ProjectForm save error:', err);
      const errMsg = err?.message || err?.code || 'Error de conexión o tiempo de espera agotado';
      setSaveError(errMsg);
      setSaveStatus('error');
      window.showToast?.(
        isEdit
          ? `Proyecto no guardado: ${errMsg}`
          : `Proyecto no creado: ${errMsg}`,
        'error'
      );
      if (modalBodyRef.current) {
        modalBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const isLocked = saveStatus === 'saving' || saveStatus === 'success';

  return (
    <div className="modal-overlay">
      <div className="modal-content" style={{ maxWidth: '750px', position: 'relative', overflow: 'hidden' }}>
        {/* Blocking Progress / Success Overlay while saving or confirming */}
        {(saveStatus === 'saving' || saveStatus === 'success') && (
          <div style={{
            position: 'absolute',
            inset: 0,
            zIndex: 50,
            background: 'rgba(11, 15, 25, 0.88)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '30px',
            textAlign: 'center',
            gap: '16px'
          }}>
            {saveStatus === 'saving' ? (
              <>
                <div style={{
                  width: '72px',
                  height: '72px',
                  borderRadius: '50%',
                  background: 'rgba(6, 182, 212, 0.12)',
                  border: '2px solid rgba(6, 182, 212, 0.35)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--primary-cyan)'
                }}>
                  <Loader2 size={36} style={{ animation: 'spin 0.9s linear infinite' }} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.25rem', color: '#ffffff' }}>
                    {isEdit ? 'Guardando cambios del proyecto...' : 'Creando proyecto...'}
                  </h3>
                  <p style={{ margin: '8px 0 0', fontSize: '0.9rem', color: '#94a3b8' }}>
                    Por favor espera mientras se registra en la base de datos. No cierres esta ventana.
                  </p>
                </div>
                <div style={{
                  width: '260px',
                  height: '6px',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.12)',
                  overflow: 'hidden',
                  position: 'relative'
                }}>
                  <div style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    width: '45%',
                    borderRadius: '999px',
                    background: 'linear-gradient(90deg, var(--primary-cyan), var(--primary-teal))',
                    animation: 'habitechIndeterminate 1.2s ease-in-out infinite'
                  }} />
                </div>
                <style>{`
                  @keyframes habitechIndeterminate {
                    0% { left: -45%; }
                    100% { left: 100%; }
                  }
                `}</style>
              </>
            ) : (
              <>
                <div style={{
                  width: '80px',
                  height: '80px',
                  borderRadius: '50%',
                  background: 'rgba(16, 185, 129, 0.18)',
                  border: '2px solid #10b981',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#10b981',
                  boxShadow: '0 0 30px rgba(16, 185, 129, 0.35)'
                }}>
                  <CheckCircle2 size={46} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.35rem', color: '#10b981', fontWeight: 800 }}>
                    {isEdit ? '¡Proyecto actualizado!' : '¡Proyecto creado!'}
                  </h3>
                  <p style={{ margin: '8px 0 0', fontSize: '0.92rem', color: '#e2e8f0' }}>
                    <strong>{formData.name}</strong> se guardó exitosamente.
                  </p>
                </div>
              </>
            )}
          </div>
        )}

        <div className="modal-header">
          <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Hammer size={22} style={{ color: 'var(--primary-cyan)' }} />
            {isEdit ? 'Editar Información de Obra' : 'Registrar Nueva Obra'}
          </h3>
          <button className="btn-icon" onClick={onClose} disabled={isLocked} style={{ opacity: isLocked ? 0.4 : 1 }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div ref={modalBodyRef} className="modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
            
            {/* Error notification banner (keeps modal open & data intact) */}
            {saveStatus === 'error' && (
              <div style={{
                marginBottom: '18px',
                padding: '14px 16px',
                borderRadius: '10px',
                background: 'rgba(244, 63, 94, 0.12)',
                border: '1px solid rgba(244, 63, 94, 0.4)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px'
              }}>
                <XCircle size={22} style={{ color: '#f43f5e', flexShrink: 0, marginTop: '2px' }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#f43f5e' }}>
                    {isEdit ? 'Proyecto no guardado' : 'Proyecto no creado'}
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', marginTop: '3px' }}>
                    {saveError}
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '4px' }}>
                    Tus datos siguen aquí. Puedes revisar la información y volver a intentar guardar.
                  </div>
                </div>
              </div>
            )}
            
            {/* General Info */}
            <div style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '15px', marginBottom: '20px' }}>
              <h4 style={{ fontSize: '0.95rem', color: 'var(--primary-cyan)', marginBottom: '12px' }}>Información Básica</h4>
              <div className="form-group">
                <label>Nombre Comercial de la Obra</label>
                <input
                  type="text"
                  name="name"
                  className="form-control"
                  placeholder="Ej: Residencia Altos de Robledo"
                  value={formData.name}
                  onChange={handleInputChange}
                  required
                />
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Presupuesto Total Contratado ($)</label>
                  <input
                    type="number"
                    name="totalCost"
                    className="form-control"
                    placeholder="Ej. 120000000"
                    value={formData.totalCost || ''}
                    onChange={handleInputChange}
                    required
                  />
                </div>
                <div className="form-group">
                  <label>Estado de Obra</label>
                  <select
                    name="status"
                    className="form-control"
                    value={formData.status}
                    onChange={handleInputChange}
                  >
                    <option value="planning">Planificación</option>
                    <option value="active">En Obra</option>
                    <option value="halted">Detenido</option>
                    <option value="completed">Terminado</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Fecha de Inicio</label>
                  <input
                    type="date"
                    name="startDate"
                    className="form-control"
                    value={formData.startDate}
                    onChange={handleInputChange}
                  />
                </div>
                <div className="form-group">
                  <label>Fecha Estimada Fin</label>
                  <input
                    type="date"
                    name="endDate"
                    className="form-control"
                    value={formData.endDate}
                    onChange={handleInputChange}
                  />
                </div>
              </div>

              {isEdit && (
                <div className="form-group">
                  <label>Progreso de Obra ({formData.progress}%)</label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                    <input
                      type="range"
                      name="progress"
                      min="0"
                      max="100"
                      className="form-control"
                      style={{ padding: '0', height: '8px' }}
                      value={formData.progress}
                      onChange={handleInputChange}
                    />
                    <span style={{ fontWeight: 700, minWidth: '40px' }}>{formData.progress}%</span>
                  </div>
                </div>
              )}
            </div>

            {/* Project Manager Info */}
            <div style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '15px', marginBottom: '20px' }}>
              <h4 style={{ fontSize: '0.95rem', color: 'var(--primary-cyan)', marginBottom: '12px' }}>Gestión de la Obra</h4>
              <div className="form-row">
                <div className="form-group">
                  <label>Project Manager Asignado</label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      name="managerName"
                      className="form-control"
                      style={{ paddingLeft: '35px' }}
                      placeholder="Nombre del PM (Ej. Carlos Ruiz)"
                      value={formData.managerName}
                      onChange={handleInputChange}
                    />
                    <User size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  </div>
                </div>
                <div className="form-group">
                  <label>Teléfono del PM</label>
                  <input
                    type="tel"
                    name="managerPhone"
                    className="form-control"
                    placeholder="Teléfono del PM"
                    value={formData.managerPhone}
                    onChange={handleInputChange}
                  />
                </div>
              </div>
            </div>

            {/* Client Info */}
            <div style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '15px', marginBottom: '20px' }}>
              <h4 style={{ fontSize: '0.95rem', color: 'var(--primary-cyan)', marginBottom: '12px' }}>Datos del Cliente</h4>
              <div className="form-group">
                <label>Nombre Completo del Cliente</label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    name="clientName"
                    className="form-control"
                    style={{ paddingLeft: '35px' }}
                    placeholder="Ej. Juan Carlos Cardona"
                    value={formData.clientName}
                    onChange={handleInputChange}
                    required
                  />
                  <User size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                </div>
              </div>

              <div className="form-group" style={{ marginTop: '12px' }}>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>Cédula o NIT del Cliente (Acceso Portal Clientes)</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--primary-cyan)', fontWeight: 600 }}>Login Portal</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="text"
                    name="clientDocumentId"
                    className="form-control"
                    style={{ paddingLeft: '35px' }}
                    placeholder="Ej. 1020304050"
                    value={formData.clientDocumentId || ''}
                    onChange={handleInputChange}
                  />
                  <CreditCard size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                </div>
                <small style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '4px', display: 'block' }}>
                  Con este número de cédula el cliente podrá ingresar al portal para ver su bitácora, avances fotográficos, ficha técnica y expedientes.
                </small>
              </div>

              <div className="form-row">
                <div className="form-group">
                  <label>Teléfono de Contacto</label>
                  <input
                    type="tel"
                    name="clientPhone"
                    className="form-control"
                    placeholder="Ej. +57 310 123 4567"
                    value={formData.clientPhone}
                    onChange={handleInputChange}
                  />
                </div>
                <div className="form-group">
                  <label>Correo Electrónico</label>
                  <input
                    type="email"
                    name="clientEmail"
                    className="form-control"
                    placeholder="Ej. cliente@email.com"
                    value={formData.clientEmail}
                    onChange={handleInputChange}
                  />
                </div>
              </div>
              <div className="form-group" style={{ marginTop: '12px' }}>
                <label>Dirección del Cliente (para Facturación/Recibos)</label>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Ej: Calle 4 #15-32, Barrio El Centro (Dirección dada por el cliente)"
                  value={formData.location?.customAddress || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormData(prev => ({
                      ...prev,
                      location: {
                        ...prev.location,
                        customAddress: val
                      }
                    }));
                  }}
                />
              </div>
            </div>



            {/* CUSTOM PAYMENT PLAN EDITOR */}
            <div style={{ borderBottom: '1px solid var(--border-glass)', paddingBottom: '15px', marginBottom: '20px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                <h4 style={{ fontSize: '0.95rem', color: 'var(--primary-cyan)' }}>Organizar Plan de Pagos del Cliente</h4>
                <button type="button" className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }} onClick={handleAddMilestone}>
                  <Plus size={14} /> Agregar Hito
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {formData.paymentPlan.map((milestone, idx) => (
                  <div key={milestone.id} style={{ display: 'flex', gap: '10px', alignItems: 'center', background: 'rgba(255,255,255,0.01)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-glass)' }}>
                    
                    {/* Milestone Name */}
                    <div style={{ flex: 2 }}>
                      <input
                        type="text"
                        className="form-control"
                        placeholder="Concepto (ej: Cimentación)"
                        value={milestone.name}
                        onChange={(e) => handleMilestoneChange(milestone.id, 'name', e.target.value)}
                        required
                      />
                    </div>

                    {/* Percentage */}
                    <div style={{ width: '85px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="%"
                        min="0"
                        max="100"
                        step="0.01"
                        value={milestone.percentage || ''}
                        onChange={(e) => handleMilestoneChange(milestone.id, 'percentage', e.target.value)}
                        required
                      />
                      <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>%</span>
                    </div>

                    {/* Due Date */}
                    <div style={{ flex: 1.2 }}>
                      <input
                        type="date"
                        className="form-control"
                        value={milestone.dueDate}
                        onChange={(e) => handleMilestoneChange(milestone.id, 'dueDate', e.target.value)}
                        required
                      />
                    </div>

                    {/* Amount input */}
                    <div style={{ width: '150px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>$</span>
                      <input
                        type="number"
                        className="form-control"
                        placeholder="Monto"
                        min="0"
                        value={milestone.amount !== undefined && milestone.amount !== null ? milestone.amount : ''}
                        onChange={(e) => handleMilestoneChange(milestone.id, 'amount', e.target.value)}
                        required
                      />
                    </div>

                    {/* Delete item */}
                    <button 
                      type="button" 
                      className="btn-icon" 
                      style={{ padding: '6px', color: 'var(--primary-red)', background: 'rgba(244,63,94,0.05)', borderColor: 'rgba(244,63,94,0.1)' }}
                      onClick={() => handleRemoveMilestone(milestone.id)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              {/* Percentages validation display */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '15px', padding: '10px 15px', borderRadius: '8px', background: isPlanValid ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)', border: isPlanValid ? '1px solid rgba(16,185,129,0.2)' : '1px solid rgba(245,158,11,0.2)' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Total del Presupuesto Distribuido:
                </span>
                <span style={{ fontWeight: 700, fontSize: '0.95rem', color: isPlanValid ? 'var(--primary-teal)' : 'var(--primary-orange)' }}>
                  {totalPercentage.toFixed(2)}% / 100% {isPlanValid ? '✓ Listo' : '⚠️ Pendiente'}
                </span>
              </div>
            </div>

            {/* Map Selection */}
            <div>
              <h4 style={{ fontSize: '0.95rem', color: 'var(--primary-cyan)', marginBottom: '12px' }}>Localización de la Obra (Pin)</h4>
              <MapSelector location={formData.location} onChange={handleLocationChange} />
            </div>

          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={isLocked}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={isLocked} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
              {saveStatus === 'saving' ? (
                <>
                  <Loader2 size={16} style={{ animation: 'spin 0.9s linear infinite' }} />
                  <span>{isEdit ? 'Guardando...' : 'Creando proyecto...'}</span>
                </>
              ) : saveStatus === 'success' ? (
                <>
                  <CheckCircle2 size={16} />
                  <span>{isEdit ? '¡Proyecto actualizado!' : '¡Proyecto creado!'}</span>
                </>
              ) : saveStatus === 'error' ? (
                <>
                  <RefreshCw size={16} />
                  <span>Reintentar Guardar</span>
                </>
              ) : (
                <>
                  <Save size={16} />
                  <span>{isEdit ? 'Guardar Cambios' : 'Crear Proyecto'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
