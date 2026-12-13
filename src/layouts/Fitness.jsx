import { useState, useEffect, useMemo } from 'react';
import { db, auth } from '../firebase';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy } from 'firebase/firestore';
import './Proyectos.css';
import './Finanzas.css';
import './Fitness.css';


const Fitness = ({ peso = '', estatura = '' }) => {

  // --- RUTINAS STATES ---
  const [isRutinaModalOpen, setIsRutinaModalOpen] = useState(false);
  const [newRutinaForm, setNewRutinaForm] = useState({ titulo: '', estado: 'activo' });
  const [ejercicioForm, setEjercicioForm] = useState({});

  const [draggingRutinaId, setDraggingRutinaId] = useState(null);
  const [draggingFromDay, setDraggingFromDay] = useState(null);
  const [dragOverDay, setDragOverDay] = useState(null);
  const [dayPage, setDayPage] = useState(0);
  const [expandedDays, setExpandedDays] = useState(new Set());

  const [currentWeekStart, setCurrentWeekStart] = useState(() => {
    const today = new Date();
    const day = today.getDay();
    const diff = today.getDate() - day + (day === 0 ? -6 : 1);
    return new Date(today.setDate(diff));
  });
  const pesoNum = parseFloat(peso) || 0;
  const estNum = parseFloat(estatura) || 0;
  const imc = estNum > 0 ? (pesoNum / Math.pow(estNum / 100, 2)).toFixed(1) : 0;
  const imcPercent = Math.min(Math.max(((imc - 12) / 28) * 100, 0), 100);

  let bodyType = 'normal';
  let bodyLabel = 'Peso Saludable';
  if (imc < 18.5) { bodyType = 'delgado'; bodyLabel = 'Bajo Peso'; }
  else if (imc >= 25 && imc < 30) { bodyType = 'sobrepeso'; bodyLabel = 'Sobrepeso'; }
  else if (imc >= 30) { bodyType = 'obeso'; bodyLabel = 'Obesidad'; }

  const [rutinas, setRutinas] = useState([]);
  const [pesoRegistros, setPesoRegistros] = useState([]);
  const [nuevoPeso, setNuevoPeso] = useState('');

  const rachaDiaria = useMemo(() => {
    const fechas = new Set(
      rutinas.flatMap(r => (r.historial || []).map(h => h.fechaISO).filter(Boolean))
    );
    const diasConRutinas = new Set(rutinas.flatMap(r => r.diasAsignados || []));
    let streak = 0;
    const hoy = new Date();
    for (let i = 0; i < 365; i++) {
      const d = new Date(hoy);
      d.setDate(hoy.getDate() - i);
      const iso = d.toISOString().split('T')[0];
      const dow = d.getDay() === 0 ? 6 : d.getDay() - 1;
      if (fechas.has(iso)) { streak++; }
      else if (diasConRutinas.size > 0 && !diasConRutinas.has(dow)) { continue; }
      else { break; }
    }
    return streak;
  }, [rutinas]);

  const pesoChartData = useMemo(() => {
    if (pesoRegistros.length === 0) return null;

    const sorted = [...pesoRegistros].sort((a, b) => a.fecha.localeCompare(b.fecha));
    const todayISO = new Date().toISOString().split('T')[0];

    const startDate = new Date(sorted[0].fecha + 'T12:00:00');
    startDate.setDate(startDate.getDate() - 7);
    const endDate = new Date(todayISO + 'T12:00:00');
    endDate.setDate(endDate.getDate() + 3);
    const totalMs = endDate - startDate;

    const mL = 38, mT = 12, cW = 640, cH = 130;
    const toX = (iso) => mL + ((new Date(iso + 'T12:00:00') - startDate) / totalMs) * cW;

    const allW = sorted.map(r => r.peso);
    const minW = Math.min(...allW) - 1.5;
    const maxW = Math.max(...allW) + 1.5;
    const toY = (w) => mT + cH - ((w - minW) / Math.max(maxW - minW, 1)) * cH;

    const actualPts = sorted.map(r => ({ x: toX(r.fecha), y: toY(r.peso), peso: r.peso, fecha: r.fecha }));
    const actualPath = actualPts.length < 2 ? '' :
      `M ${actualPts[0].x.toFixed(1)},${actualPts[0].y.toFixed(1)} ` +
      actualPts.slice(1).map(p => `L ${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    const xLabels = [];
    const firstMonth = new Date(startDate.getFullYear(), startDate.getMonth(), 1, 12, 0, 0);
    if (firstMonth < startDate) firstMonth.setMonth(firstMonth.getMonth() + 1);
    const monthCursor = new Date(firstMonth);
    while (monthCursor <= endDate) {
      xLabels.push({ x: toX(monthCursor.toISOString().split('T')[0]), label: monthCursor.toLocaleString('es-ES', { month: 'short' }) });
      monthCursor.setMonth(monthCursor.getMonth() + 1);
    }

    const yLabels = [];
    const range = maxW - minW;
    const yStep = range <= 4 ? 0.5 : range <= 8 ? 1 : 2;
    const yStart = Math.ceil(minW / yStep) * yStep;
    const ySteps = Math.floor((maxW - yStart) / yStep) + 1;
    for (let i = 0; i < ySteps; i++) {
      const w = Math.round((yStart + i * yStep) * 10) / 10;
      yLabels.push({ y: toY(w), label: w % 1 === 0 ? w.toString() : w.toFixed(1) });
    }

    return { actualPath, actualPts, xLabels, yLabels, mL, mT, cW, cH, todayX: toX(todayISO) };
  }, [pesoRegistros]);

  useEffect(() => {
    if (!auth.currentUser) return;
    const uid = auth.currentUser.uid;

    const qRutinas = query(collection(db, 'usuarios', uid, 'rutinas'), orderBy('createdAt', 'desc'));
    const unRutinas = onSnapshot(qRutinas, (snap) => {
      setRutinas(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    const qPeso = query(collection(db, 'usuarios', uid, 'pesoRegistros'), orderBy('fecha', 'asc'));
    const unPeso = onSnapshot(qPeso, snap => {
      setPesoRegistros(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => { unRutinas(); unPeso(); };
  }, []);

  // --- PESO CRUD ---
  const registrarMedida = async () => {
    const kg = parseFloat(nuevoPeso);
    if (isNaN(kg) || kg <= 0 || !auth.currentUser) return;
    const hoy = new Date();
    const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    await addDoc(collection(db, 'usuarios', auth.currentUser.uid, 'pesoRegistros'), {
      fecha,
      peso: kg,
      createdAt: hoy.toISOString(),
    });
    setNuevoPeso('');
  };

  const eliminarPesoRegistro = async (id) => {
    if (auth.currentUser) await deleteDoc(doc(db, 'usuarios', auth.currentUser.uid, 'pesoRegistros', id));
  };


  // --- ACTIVITY GRAPH (Rutinas tab) — datos reales del calendario semanal ---
  // Se calcula después de weekDays/completedPerDay en el flujo de render

  const dayNames = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const todayDate = new Date();
  const weekDays = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(currentWeekStart);
    d.setDate(d.getDate() + i);
    return d;
  });

  const prevWeek = () => { const d = new Date(currentWeekStart); d.setDate(d.getDate() - 7); setCurrentWeekStart(d); };
  const nextWeek = () => { const d = new Date(currentWeekStart); d.setDate(d.getDate() + 7); setCurrentWeekStart(d); };

  // Intensidad manual por día: máximo nivel (1-5) registrado ese día
  const HEAT_OPACITIES = [0, 0.18, 0.36, 0.55, 0.73, 0.92];
  const intensidadPerDay = weekDays.map(date => {
    const dayISO = date.toISOString().split('T')[0];
    const entries = rutinas.flatMap(r => (r.historial || []).filter(h => h.fechaISO === dayISO));
    if (entries.length === 0) return 0;
    return Math.max(...entries.map(h => h.intensidad || 0));
  });

  const getHeatBg = (level) => {
    if (!level) return undefined;
    return `rgba(240,127,18,${HEAT_OPACITIES[Math.min(level, 5)]})`;
  };

  // Curva SVG para el gráfico de Actividad Semanal — usa intensidad manual (0-5 → normalizado)
  const volCoords = intensidadPerDay.map((v, i) => ({ x: i * 100 + 50, y: 100 - (v / 5) * 88 }));
  let linePath = '', areaPath = '';
  if (volCoords.length > 0) {
    linePath = `M ${volCoords[0].x},${volCoords[0].y}`;
    for (let i = 0; i < volCoords.length - 1; i++) {
      const cx = (volCoords[i].x + volCoords[i + 1].x) / 2;
      linePath += ` C ${cx},${volCoords[i].y} ${cx},${volCoords[i + 1].y} ${volCoords[i + 1].x},${volCoords[i + 1].y}`;
    }
    areaPath = `${linePath} L ${volCoords[volCoords.length - 1].x},100 L ${volCoords[0].x},100 Z`;
  }

  let rachaIcon = '🧊', rachaClass = 'racha-none';
  if (rachaDiaria > 0 && rachaDiaria < 3)  { rachaIcon = '🏃'; rachaClass = 'racha-low'; }
  else if (rachaDiaria >= 3 && rachaDiaria < 7) { rachaIcon = '🔥'; rachaClass = 'racha-med'; }
  else if (rachaDiaria >= 7)               { rachaIcon = '⚡'; rachaClass = 'racha-high'; }

  // --- RUTINAS CRUD ---
  const updateRutinaDB = async (id, data) => {
    if (auth.currentUser) await updateDoc(doc(db, 'usuarios', auth.currentUser.uid, 'rutinas', id), data);
  };

  const toggleFechaEspecifica = async (rutinaId, dayISO) => {
    const r = rutinas.find(r => r.id === rutinaId);
    if (!r || !auth.currentUser) return;
    const fechas = r.fechasEspecificas || [];
    const nuevo = fechas.includes(dayISO) ? fechas.filter(f => f !== dayISO) : [...fechas, dayISO];
    await updateRutinaDB(rutinaId, { fechasEspecificas: nuevo });
  };

  const desregistrarEntrenamiento = async (rutinaId, dayISO) => {
    const r = rutinas.find(r => r.id === rutinaId);
    if (!r || !auth.currentUser) return;
    const idx = (r.historial || []).findIndex(h => h.fechaISO === dayISO);
    if (idx === -1) return;
    await updateRutinaDB(rutinaId, { historial: r.historial.filter((_, i) => i !== idx) });
  };

  const registrarEntrenamiento = async (rutinaId, dayISO, intensidad = 3) => {
    const r = rutinas.find(r => r.id === rutinaId);
    if (r && auth.currentUser) {
      const reg = {
        id: Date.now(),
        fecha: new Date(dayISO + 'T12:00:00').toLocaleDateString(),
        fechaISO: dayISO,
        detalle: 'Completado',
        caloriasQuemadas: 0,
        intensidad,
      };
      await updateRutinaDB(rutinaId, { historial: [reg, ...(r.historial || [])] });
    }
  };

  const eliminarRegistroHistorial = async (rutinaId, regId) => {
    const r = rutinas.find(r => r.id === rutinaId);
    if (r && auth.currentUser) await updateRutinaDB(rutinaId, { historial: r.historial.filter(h => h.id !== regId) });
  };

  const agregarCategoriaRutina = async (rutinaId) => {
    const cat = prompt('Añadir categoría (Ej. Casa, Gym, Cardio):');
    const r = rutinas.find(x => x.id === rutinaId);
    if (cat?.trim() && r && auth.currentUser) await updateRutinaDB(rutinaId, { categorias: [...(r.categorias || []), cat] });
  };

  const eliminarCategoriaRutina = async (rutinaId, i) => {
    const r = rutinas.find(x => x.id === rutinaId);
    if (r && auth.currentUser) await updateRutinaDB(rutinaId, { categorias: r.categorias.filter((_, j) => j !== i) });
  };

  const toggleDiaRutina = async (rutinaId, dayIdx) => {
    const r = rutinas.find(x => x.id === rutinaId);
    if (r && auth.currentUser) {
      const dias = r.diasAsignados || [];
      const nuevo = dias.includes(dayIdx) ? dias.filter(d => d !== dayIdx) : [...dias, dayIdx].sort();
      await updateRutinaDB(rutinaId, { diasAsignados: nuevo });
    }
  };

  const moverRutinaDeCalendario = async (rutinaId, fromDay, toDay) => {
    if (fromDay === toDay) return;
    const r = rutinas.find(x => x.id === rutinaId);
    if (r && auth.currentUser) {
      const dias = (r.diasAsignados || []).filter(d => d !== fromDay);
      if (!dias.includes(toDay)) dias.push(toDay);
      await updateRutinaDB(rutinaId, { diasAsignados: dias.sort((a, b) => a - b) });
    }
  };

  const toggleArchivarRutina = async (id) => {
    const r = rutinas.find(x => x.id === id);
    if (r && auth.currentUser) await updateRutinaDB(id, { archivada: !r.archivada });
  };

  const eliminarRutina = async (id) => {
    if (auth.currentUser) await deleteDoc(doc(db, 'usuarios', auth.currentUser.uid, 'rutinas', id));
  };

  const agregarEnlaceRutina = async (id) => {
    const r = rutinas.find(x => x.id === id);
    if (r && auth.currentUser) await updateRutinaDB(id, { enlaces: [...(r.enlaces || []), { id: Date.now(), titulo: '', url: '', guardado: false }] });
  };

  const updateEnlaceRutina = async (rutinaId, enlaceId, field, value) => {
    const r = rutinas.find(x => x.id === rutinaId);
    if (r && auth.currentUser) await updateRutinaDB(rutinaId, { enlaces: r.enlaces.map(e => e.id === enlaceId ? { ...e, [field]: value } : e) });
  };

  const eliminarEnlaceRutina = async (rutinaId, enlaceId) => {
    const r = rutinas.find(x => x.id === rutinaId);
    if (r && auth.currentUser) await updateRutinaDB(rutinaId, { enlaces: r.enlaces.filter(e => e.id !== enlaceId) });
  };

  // --- EJERCICIOS (lista simple por rutina) ---
  const agregarEjercicio = async (rutinaId) => {
    const form = ejercicioForm[rutinaId] || {};
    const nombre = (form.nombre || '').trim();
    if (!nombre) return;
    const r = rutinas.find(x => x.id === rutinaId);
    if (!r || !auth.currentUser) return;
    const nuevo = { id: Date.now(), nombre, detalle: (form.detalle || '').trim() };
    await updateRutinaDB(rutinaId, { ejercicios: [...(r.ejercicios || []), nuevo] });
    setEjercicioForm(p => ({ ...p, [rutinaId]: { nombre: '', detalle: '' } }));
  };

  const eliminarEjercicio = async (rutinaId, ejercicioId) => {
    const r = rutinas.find(x => x.id === rutinaId);
    if (r && auth.currentUser) await updateRutinaDB(rutinaId, { ejercicios: (r.ejercicios || []).filter(e => e.id !== ejercicioId) });
  };

  const handleCreateRutina = async () => {
    if (!newRutinaForm.titulo) return alert('El título es obligatorio');
    if (!auth.currentUser) return;
    await addDoc(collection(db, 'usuarios', auth.currentUser.uid, 'rutinas'), {
      titulo: newRutinaForm.titulo, estado: newRutinaForm.estado,
      archivada: false, diasAsignados: [], categorias: [], ejercicios: [], historial: [], enlaces: [],
      createdAt: new Date().toISOString(),
    });
    setIsRutinaModalOpen(false);
    setNewRutinaForm({ titulo: '', estado: 'activo' });
  };

  const rutinasActivas   = rutinas.filter(r => !r.archivada);
  const rutinasArchivadas = rutinas.filter(r =>  r.archivada);


  // ======================================================
  return (
    <div className="proyectos-container">
      <header className="proyectos-header">
        <div>
          <h1 className="page-title">Fitness</h1>
          <p className="page-subtitle">Tus rutinas de entrenamiento y tu registro de peso.</p>
        </div>
      </header>

      <div>
          <div className="finance-content-grid">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', minWidth: 0 }}>

              {/* Calendario Semanal — Planner */}
              <div className="proyecto-card cal-planner-card">
                <div className="calendar-header-fitness">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <h3>Calendario Semanal</h3>
                    <div className={`racha-badge ${rachaClass}`}>
                      <span className="racha-icon">{rachaIcon}</span>
                      <span className="racha-text">{rachaDiaria} {rachaDiaria === 1 ? 'Día' : 'Días'}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <button className="btn-icon-action" onClick={() => setDayPage(p => Math.max(0, p - 1))} disabled={dayPage === 0} style={{ opacity: dayPage === 0 ? 0.3 : 1 }}>‹</button>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', minWidth: '4rem', textAlign: 'center' }}>
                      {dayPage === 0 ? 'Lun – Jue' : 'Vie – Dom'}
                    </span>
                    <button className="btn-icon-action" onClick={() => setDayPage(p => Math.min(1, p + 1))} disabled={dayPage === 1} style={{ opacity: dayPage === 1 ? 0.3 : 1 }}>›</button>
                    <span style={{ width: '1px', height: '16px', background: 'rgba(255,255,255,0.1)', margin: '0 0.25rem' }} />
                    <button className="btn-icon-action" onClick={prevWeek}>←</button>
                    <span className="calendar-month">{currentWeekStart.toLocaleString('es-ES', { month: 'short', year: 'numeric' })}</span>
                    <button className="btn-icon-action" onClick={nextWeek}>→</button>
                  </div>
                </div>

                <div className="cal-planner-columns">
                  {weekDays.slice(dayPage * 4, dayPage * 4 + 4).map((date, i) => {
                    const wIdx           = dayPage * 4 + i;
                    const isToday        = date.toDateString() === todayDate.toDateString();
                    const dayISO         = date.toISOString().split('T')[0];
                    const heatBg         = getHeatBg(intensidadPerDay[wIdx]);
                    const draggingRutina = rutinas.find(r => r.id === draggingRutinaId);
                    const willRemove     = draggingFromDay === null && draggingRutina && (draggingRutina.diasAsignados || []).includes(wIdx);
                    const dayRoutines    = rutinasActivas.filter(r =>
                      (r.diasAsignados || []).includes(wIdx) || (r.fechasEspecificas || []).includes(dayISO)
                    );
                    const doneToday      = dayRoutines.filter(r => (r.historial || []).some(h => h.fechaISO === dayISO));
                    const MAX_CAL        = 2;
                    const isExpanded     = expandedDays.has(wIdx);
                    const visibleRoutines = isExpanded ? dayRoutines : dayRoutines.slice(0, MAX_CAL);
                    const hiddenCount    = dayRoutines.length - MAX_CAL;
                    return (
                      <div
                        key={wIdx}
                        className={[
                          'cal-day-col',
                          isToday ? 'today' : '',
                          draggingRutinaId ? 'drop-target' : '',
                          dragOverDay === wIdx && draggingRutinaId ? 'drag-over' : '',
                          willRemove && dragOverDay === wIdx ? 'will-remove' : '',
                        ].filter(Boolean).join(' ')}
                        onDragOver={e => { e.preventDefault(); setDragOverDay(wIdx); }}
                        onDragLeave={() => setDragOverDay(null)}
                        onDrop={e => {
                          e.preventDefault();
                          if (draggingRutinaId) {
                            if (draggingFromDay !== null) {
                              moverRutinaDeCalendario(draggingRutinaId, draggingFromDay, wIdx);
                            } else {
                              toggleDiaRutina(draggingRutinaId, wIdx);
                            }
                          }
                          setDraggingRutinaId(null);
                          setDraggingFromDay(null);
                          setDragOverDay(null);
                        }}
                      >
                        <div className="cal-day-header" style={heatBg ? { background: heatBg } : undefined}>
                          <div className="cal-day-name-num">
                            <span className="cal-day-name">{dayNames[wIdx]}</span>
                            <span className={`cal-day-num ${isToday ? 'today' : ''}`}>{date.getDate()}</span>
                          </div>
                          {doneToday.length > 0 && (
                            <span className="cal-done-count">✓ {doneToday.length}</span>
                          )}
                        </div>

                        <div className="cal-day-body">
                          {dayRoutines.length === 0 && (
                            <div className="cal-empty-day">Sin rutinas</div>
                          )}
                          {visibleRoutines.map(rutina => {
                            const isDoneToday = (rutina.historial || []).some(h => h.fechaISO === dayISO);
                            return (
                              <div
                                key={rutina.id}
                                className={`cal-routine-card ${isDoneToday ? 'done' : ''}`}
                                draggable
                                onDragStart={e => { e.stopPropagation(); setDraggingRutinaId(rutina.id); setDraggingFromDay(wIdx); }}
                                onDragEnd={() => { setDraggingRutinaId(null); setDraggingFromDay(null); setDragOverDay(null); }}
                              >
                                <div className="cal-routine-card-header">
                                  <span className="drag-handle" style={{ fontSize: '0.9rem' }}>⠿</span>
                                  <span className="cal-routine-title" title={rutina.titulo}>{rutina.titulo}</span>
                                  {isDoneToday && <span className="cal-done-badge">✓</span>}
                                  <button
                                    className={`btn-pin-date${(rutina.fechasEspecificas || []).includes(dayISO) ? ' active' : ''}`}
                                    onClick={e => { e.stopPropagation(); toggleFechaEspecifica(rutina.id, dayISO); }}
                                    title={(rutina.fechasEspecificas || []).includes(dayISO) ? 'Quitar de esta fecha' : 'Fijar solo a esta fecha'}
                                  >📌</button>
                                  {(rutina.enlaces || []).filter(e => e.guardado).length > 0 && (
                                    <a href={(rutina.enlaces.find(e => e.guardado) || {}).url} target="_blank" rel="noopener noreferrer" className="cal-video-link" title="Ver video">🎬</a>
                                  )}
                                </div>

                                {!isDoneToday && (
                                  <div className="register-workout-row" style={{ marginTop: '0.5rem' }}>
                                    <button className="btn-register-workout" onClick={() => registrarEntrenamiento(rutina.id, dayISO)}>
                                      <span className="register-check">✓</span>
                                      <span>Hecho</span>
                                    </button>
                                  </div>
                                )}
                                {isDoneToday && (
                                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.4rem' }}>
                                    <p className="cal-done-label" style={{ margin: 0 }}>
                                      ✓ {(rutina.historial || []).filter(h => h.fechaISO === dayISO).length} sesión(es)
                                    </p>
                                    <button
                                      className="btn-icon-action"
                                      style={{ fontSize: '0.75rem', padding: '0.2rem 0.4rem' }}
                                      onClick={() => desregistrarEntrenamiento(rutina.id, dayISO)}
                                      title="Deshacer último registro"
                                    >↩</button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                          {!isExpanded && hiddenCount > 0 && (
                            <button className="cal-more-btn" onClick={() => setExpandedDays(prev => { const n = new Set(prev); n.add(wIdx); return n; })}>+{hiddenCount} más</button>
                          )}
                          {isExpanded && dayRoutines.length > MAX_CAL && (
                            <button className="cal-more-btn" onClick={() => setExpandedDays(prev => { const n = new Set(prev); n.delete(wIdx); return n; })}>Mostrar menos</button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

              </div>

              <div className="proyectos-header" style={{ alignItems: 'center' }}>
                <h2 className="page-title" style={{ fontSize: '1.5rem', color: 'var(--text-secondary)', margin: 0 }}>Rutinas de Entrenamiento</h2>
                <button className="btn-add-subcat" style={{ padding: '0.4rem 1rem', marginTop: 0 }} onClick={() => setIsRutinaModalOpen(true)}>+ Nueva Rutina</button>
              </div>

              <div className="proyectos-grid">
                {rutinasActivas.map(rutina => {
                  const todayCardISO = new Date().toISOString().split('T')[0];
                  const isDoneToday = (rutina.historial || []).some(h => h.fechaISO === todayCardISO);
                  return (
                    <div
                      key={rutina.id}
                      className="proyecto-card"
                      draggable
                      onDragStart={() => setDraggingRutinaId(rutina.id)}
                      onDragEnd={() => { setDraggingRutinaId(null); setDragOverDay(null); }}
                    >
                      <div className="proyecto-card-header">
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                            <span className="drag-handle" title="Arrastrar al calendario">⠿</span>
                            <h3>{rutina.titulo}</h3>
                            {(rutina.enlaces || []).filter(e => e.guardado).map(e => (
                              <a key={e.id} href={e.url} target="_blank" rel="noopener noreferrer" className="header-link-icon" title={e.titulo}>📎</a>
                            ))}
                          </div>
                          <div className="routine-categories">
                            {(rutina.categorias || []).map((cat, i) => (
                              <span key={i} className="routine-tag">{cat} <button className="btn-remove-cat" onClick={() => eliminarCategoriaRutina(rutina.id, i)}>×</button></span>
                            ))}
                            <button className="btn-add-link" style={{ padding: '0.2rem 0.5rem', marginTop: 0 }} onClick={() => agregarCategoriaRutina(rutina.id)}>+ Etiqueta</button>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span className={`status-badge ${rutina.estado === 'activo' ? 'en-progreso' : 'pausado'}`}>{rutina.estado}</span>
                          <button className="btn-icon-action" title="Archivar" onClick={() => toggleArchivarRutina(rutina.id)}>
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="21 8 21 21 3 21 3 8"></polyline><rect x="1" y="3" width="22" height="5"></rect><line x1="10" y1="12" x2="14" y2="12"></line></svg>
                          </button>
                        </div>
                      </div>

                      <div className="ejercicios-lista">
                        {(rutina.ejercicios || []).length === 0 && (
                          <p className="ejercicios-vacio">Sin ejercicios. Agrega los que haces en esta rutina.</p>
                        )}
                        {(rutina.ejercicios || []).map(ej => (
                          <div key={ej.id} className="ejercicio-item">
                            <span className="ejercicio-nombre">{ej.nombre}</span>
                            {ej.detalle && <span className="ejercicio-detalle">{ej.detalle}</span>}
                            <button className="btn-icon-action delete-icon ejercicio-borrar" title="Quitar ejercicio" onClick={() => eliminarEjercicio(rutina.id, ej.id)}>×</button>
                          </div>
                        ))}
                        <div className="ejercicio-form">
                          <input type="text" placeholder="Ejercicio (ej. Swing)"
                            value={ejercicioForm[rutina.id]?.nombre || ''}
                            onChange={e => setEjercicioForm(p => ({ ...p, [rutina.id]: { ...p[rutina.id], nombre: e.target.value } }))}
                            onKeyDown={e => e.key === 'Enter' && agregarEjercicio(rutina.id)} />
                          <input type="text" placeholder="3×15" className="ejercicio-form-detalle"
                            value={ejercicioForm[rutina.id]?.detalle || ''}
                            onChange={e => setEjercicioForm(p => ({ ...p, [rutina.id]: { ...p[rutina.id], detalle: e.target.value } }))}
                            onKeyDown={e => e.key === 'Enter' && agregarEjercicio(rutina.id)} />
                          <button className="btn-add-link" style={{ marginTop: 0 }} onClick={() => agregarEjercicio(rutina.id)}>+</button>
                        </div>
                      </div>

                      <div className="enlaces-container" style={{ marginTop: '0.75rem' }}>
                        {(rutina.enlaces || []).map(enlace => (
                          !enlace.guardado ? (
                            <div key={enlace.id} className="link-editor-container">
                              <div className="link-inputs-row">
                                <input type="text" className="link-input-modern" placeholder="Título..." value={enlace.titulo} onChange={e => updateEnlaceRutina(rutina.id, enlace.id, 'titulo', e.target.value)} />
                                <input type="url" className="link-input-modern" placeholder="https://..." value={enlace.url} onChange={e => updateEnlaceRutina(rutina.id, enlace.id, 'url', e.target.value)} />
                              </div>
                              <div className="link-actions" style={{ justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                                <button className="btn-delete-link" onClick={() => eliminarEnlaceRutina(rutina.id, enlace.id)}>Cancelar</button>
                                <button className="btn-save-link" onClick={() => { if (enlace.url && enlace.titulo) updateEnlaceRutina(rutina.id, enlace.id, 'guardado', true); else alert('Ingresa título y URL.'); }}>Guardar</button>
                              </div>
                            </div>
                          ) : (
                            <div key={enlace.id} className="link-saved-display">
                              <a href={enlace.url} target="_blank" rel="noopener noreferrer">📎 {enlace.titulo}</a>
                              <div className="link-actions">
                                <button className="btn-edit-link" onClick={() => updateEnlaceRutina(rutina.id, enlace.id, 'guardado', false)}>Editar</button>
                                <button className="btn-delete-link" onClick={() => eliminarEnlaceRutina(rutina.id, enlace.id)}>Eliminar</button>
                              </div>
                            </div>
                          )
                        ))}
                        <button className="btn-add-link" onClick={() => agregarEnlaceRutina(rutina.id)}>+ Añadir Enlace</button>
                      </div>

                      <div className="register-workout-row" style={{ marginTop: '1rem' }}>
                        <button
                          className={`btn-register-workout ${isDoneToday ? 'complete' : ''}`}
                          onClick={() => registrarEntrenamiento(rutina.id, todayCardISO)}
                        >
                          <span className="register-check">✓</span>
                          <span>{isDoneToday ? 'Registrar otra sesión' : 'Registrar sesión'}</span>
                        </button>
                      </div>
                      {isDoneToday && (
                        <p className="cal-done-label" style={{ margin: '0.4rem 0 0', fontSize: '0.75rem' }}>
                          ✓ Hoy: {(rutina.historial || []).filter(h => h.fechaISO === todayCardISO).length} sesión(es)
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Columna derecha: IMC */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem', minWidth: 0 }}>
              <div className="proyecto-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
                  <div>
                    <span className="summary-title">Índice de Masa Corporal (IMC)</span>
                    <p className="chart-legend" style={{ marginBottom: 0 }}>Evalúa la relación entre tu peso y estatura.</p>
                    <h3 className="summary-amount" style={{ marginTop: '0.5rem' }}>{imc}</h3>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0.5rem 0 0 0' }}>Peso: {pesoNum}kg | Estatura: {estNum}cm</p>
                  </div>
                  <span className={`bmi-status-badge ${bodyType}`} style={{ padding: '0.2rem 0.6rem', fontSize: '0.65rem' }}>{bodyLabel}</span>
                </div>
                <div className="bmi-gauge-track" style={{ height: '8px', marginBottom: '2rem' }}>
                  <div className="bmi-gauge-marker" style={{ left: `${imcPercent}%`, top: '-3px', height: '14px', width: '4px', borderRadius: '2px' }}></div>
                </div>
                <div style={{ paddingTop: '2rem', borderTop: '1px dashed rgba(255,255,255,0.1)' }}>
                  <h3 className="summary-title" style={{ marginBottom: '1rem' }}>Actividad Semanal</h3>
                  <p className="chart-legend">
                    {weekDays[0].toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })} – {weekDays[6].toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                  <svg viewBox="0 0 700 120" style={{ width: '100%', height: 'auto', maxHeight: '140px', overflow: 'visible' }}>
                    <defs><linearGradient id="vol-grad" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--soma-orange)" stopOpacity="0.4" /><stop offset="100%" stopColor="var(--soma-orange)" stopOpacity="0" /></linearGradient></defs>
                    <path d={areaPath} fill="url(#vol-grad)" />
                    <path d={linePath} fill="none" stroke="var(--soma-orange)" strokeWidth="3" style={{ filter: 'drop-shadow(0 4px 6px rgba(240,127,18,0.4))' }} />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* REGISTRO DE PESO */}
          <div className="peso-tracking-card" style={{ marginTop: '2rem' }}>
            {pesoRegistros.length === 0 ? (
              <div className="peso-empty-layout">
                <div>
                  <h3 style={{ margin: '0 0 0.3rem', fontSize: '1rem', fontWeight: 500 }}>Registro de Peso</h3>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Registra tu primer peso para ver la tendencia.</p>
                </div>
                <div className="medida-form-grid">
                  <input type="number" step="0.1" min="20" max="300" placeholder="Peso (kg)" value={nuevoPeso} onChange={e => setNuevoPeso(e.target.value)} onKeyDown={e => e.key === 'Enter' && registrarMedida()} />
                  <button className="btn-primary medida-btn-full" onClick={registrarMedida}>Registrar</button>
                </div>
              </div>
            ) : pesoChartData && (
              <div className="peso-columns-layout">

                {/* Columna izquierda: gráfica + leyenda */}
                <div className="peso-chart-col">
                  <svg viewBox="0 0 700 175" style={{ width: '100%', height: 'auto' }}>
                    {pesoChartData.yLabels.map((l, i) => (
                      <line key={i} x1={pesoChartData.mL} x2={pesoChartData.mL + pesoChartData.cW} y1={l.y} y2={l.y} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />
                    ))}
                    {pesoChartData.yLabels.map((l, i) => (
                      <text key={i} x={pesoChartData.mL - 4} y={l.y + 4} textAnchor="end" fill="var(--text-secondary)" fontSize="9">{l.label}</text>
                    ))}
                    {pesoChartData.xLabels.map((l, i) => (
                      <text key={i} x={l.x} y={pesoChartData.mT + pesoChartData.cH + 20} textAnchor="middle" fill="var(--text-secondary)" fontSize="9">{l.label}</text>
                    ))}
                    <line x1={pesoChartData.todayX} x2={pesoChartData.todayX} y1={pesoChartData.mT} y2={pesoChartData.mT + pesoChartData.cH} stroke="rgba(255,255,255,0.15)" strokeWidth="1" strokeDasharray="4 4" />
                    {pesoChartData.actualPath && <path d={pesoChartData.actualPath} fill="none" stroke="var(--soma-purple)" strokeWidth="2.5" />}
                    {pesoChartData.actualPts.map((pt, i) => (
                      <g key={i}>
                        <circle cx={pt.x} cy={pt.y} r="5" fill="var(--soma-purple)" stroke="rgba(0,0,0,0.5)" strokeWidth="2" />
                        <text x={pt.x} y={pt.y - 9} textAnchor="middle" fill="var(--soma-purple)" fontSize="9" fontWeight="600">{pt.peso}kg</text>
                      </g>
                    ))}
                  </svg>
                  <div className="peso-legend">
                    <div><span className="peso-legend-line purple" /> Peso registrado</div>
                  </div>
                </div>

                {/* Columna derecha: título, formulario y lista */}
                <div className="peso-controls-col">
                  <div style={{ marginBottom: '0.8rem' }}>
                    <h3 style={{ margin: '0 0 0.3rem', fontSize: '1rem', fontWeight: 500 }}>Registro de Peso</h3>
                    {(() => {
                      const last = [...pesoRegistros].sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
                      return (
                        <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                          Último: <strong style={{ color: 'var(--soma-purple)' }}>{last.peso} kg</strong> · {new Date(last.fecha + 'T12:00:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}
                        </p>
                      );
                    })()}
                  </div>
                  <div className="medida-form-grid" style={{ marginBottom: '0.8rem' }}>
                    <input type="number" step="0.1" min="20" max="300" placeholder="Peso (kg)" value={nuevoPeso} onChange={e => setNuevoPeso(e.target.value)} onKeyDown={e => e.key === 'Enter' && registrarMedida()} />
                    <button className="btn-primary medida-btn-full" style={{ fontSize: '0.8rem' }} onClick={registrarMedida}>Registrar</button>
                  </div>
                  <div className="peso-entries-list">
                    {[...pesoRegistros].sort((a, b) => b.fecha.localeCompare(a.fecha)).map(r => (
                      <div key={r.id} className="peso-entry-item">
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <span className="peso-entry-value">{r.peso} kg</span>
                          <span className="peso-entry-date">
                            {new Date(r.fecha + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' })}
                          </span>
                        </div>
                        <button className="btn-icon-action delete-icon" onClick={() => eliminarPesoRegistro(r.id)}>
                          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="3 6 5 6 21 6"></polyline>
                            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

              </div>
            )}
          </div>

          {/* Rutinas archivadas */}
          {rutinasArchivadas.length > 0 && (
            <div className="archived-notes-section" style={{ marginTop: '3rem', paddingTop: '2rem', borderTop: '1px dashed rgba(255,255,255,0.1)' }}>
              <div className="proyectos-header">
                <h2 className="page-title" style={{ fontSize: '1.5rem', color: 'var(--text-secondary)' }}>Rutinas Archivadas</h2>
              </div>
              <div className="archived-table-wrapper">
                <table className="archived-table">
                  <thead><tr><th>Rutina</th><th>Categorías</th><th>Días</th><th>Estado</th><th>Acciones</th></tr></thead>
                  <tbody>
                    {rutinasArchivadas.map(r => (
                      <tr key={r.id}>
                        <td className="archived-title">{r.titulo}</td>
                        <td>{(r.categorias || []).join(', ') || '—'}</td>
                        <td>{(r.diasAsignados || []).map(d => dayNames[d]).join(', ') || '—'}</td>
                        <td><span className={`status-badge ${r.estado === 'activo' ? 'en-progreso' : 'pausado'}`}>{r.estado}</span></td>
                        <td><div className="archived-actions">
                          <button className="btn-icon-action" onClick={() => toggleArchivarRutina(r.id)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg></button>
                          <button className="btn-icon-action delete-icon" onClick={() => eliminarRutina(r.id)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg></button>
                        </div></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Historial entrenamientos */}
          {rutinas.some(r => r.historial?.length > 0) && (
            <div className="archived-notes-section" style={{ marginTop: '3rem', paddingTop: '2rem', borderTop: '1px dashed rgba(255,255,255,0.1)' }}>
              <div className="proyectos-header">
                <h2 className="page-title" style={{ fontSize: '1.5rem', color: 'var(--text-secondary)' }}>Historial de Entrenamientos</h2>
              </div>
              <div className="archived-table-wrapper">
                <table className="archived-table">
                  <thead><tr><th>Fecha</th><th>Rutina</th><th>Desempeño</th><th>Acciones</th></tr></thead>
                  <tbody>
                    {rutinas.flatMap(r => (r.historial || []).map(h => ({ ...h, rutinaId: r.id, rutinaTitulo: r.titulo })))
                      .sort((a, b) => b.id - a.id)
                      .map(reg => (
                        <tr key={reg.id}>
                          <td>📅 {reg.fecha}</td>
                          <td className="archived-title">{reg.rutinaTitulo}</td>
                          <td>{reg.detalle}</td>
                          <td><div className="archived-actions">
                            <button className="btn-icon-action delete-icon" onClick={() => eliminarRegistroHistorial(reg.rutinaId, reg.id)}><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg></button>
                          </div></td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

      {/* ============================================================ */}
      {/* MODALES                                                       */}
      {/* ============================================================ */}

      {isRutinaModalOpen && (
        <div className="modal-overlay"><div className="modal-content">
          <h2>Crear Nueva Rutina</h2>
          <div className="modal-form">
            <div className="input-group"><label>Nombre de la Rutina</label><input type="text" value={newRutinaForm.titulo} onChange={e => setNewRutinaForm({ ...newRutinaForm, titulo: e.target.value })} placeholder="Ej. Día de Empuje, Full Body..." /></div>
            <div className="input-group"><label>Estado Inicial</label>
              <select value={newRutinaForm.estado} onChange={e => setNewRutinaForm({ ...newRutinaForm, estado: e.target.value })} className="modal-select">
                <option value="activo">Activo</option>
                <option value="descanso">En Descanso</option>
              </select>
            </div>
          </div>
          <div className="modal-actions">
            <button className="btn-secondary" onClick={() => setIsRutinaModalOpen(false)}>Cancelar</button>
            <button className="btn-primary" onClick={handleCreateRutina}>Guardar Rutina</button>
          </div>
        </div></div>
      )}

    </div>
  );
};

export default Fitness;
