import { useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { collection, onSnapshot, doc, setDoc } from 'firebase/firestore';
import './Proyectos.css';
import './Bienestar.css';

const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const MESES_CORTOS = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];

const NIVELES_ANIMO = [
  { v: 1, emoji: '😞', label: 'Muy mal' },
  { v: 2, emoji: '😕', label: 'Mal' },
  { v: 3, emoji: '😐', label: 'Regular' },
  { v: 4, emoji: '🙂', label: 'Bien' },
  { v: 5, emoji: '😄', label: 'Muy bien' },
];
const NIVELES_ENERGIA = ['Agotado', 'Baja', 'Normal', 'Buena', 'Alta'];
const AREAS = ['Salud', 'Familia', 'Finanzas', 'Trabajo', 'Proyectos', 'Relaciones'];
const PREGUNTAS = [
  { key: 'quePaso',    label: '¿Qué pasó este mes?',              placeholder: 'Lo más importante que viviste, lo bueno y lo difícil...' },
  { key: 'queAprendi', label: '¿Qué aprendí?',                    placeholder: 'Algo que descubriste de ti o de tu entorno...' },
  { key: 'proximoMes', label: '¿Qué quiero para el próximo mes?', placeholder: 'Una o dos cosas concretas en las que enfocarte...' },
];

const claveMes = (año, mes) => `${año}-${String(mes + 1).padStart(2, '0')}`;
const emojiAnimo = v => NIVELES_ANIMO.find(n => n.v === v)?.emoji || '·';

// ── Formulario de un mes (se monta de nuevo al cambiar de mes) ──
const FormularioMes = ({ clave, inicial }) => {
  const [form, setForm] = useState(() => ({
    animo: 0, energia: 0, quePaso: '', queAprendi: '', proximoMes: '',
    ...inicial,
    areas: { ...(inicial?.areas || {}) },
  }));
  const [estado, setEstado] = useState(inicial ? 'guardado' : '');

  const cambiar = cambios => { setForm(p => ({ ...p, ...cambios })); setEstado('cambios'); };
  const cambiarArea = (area, v) => { setForm(p => ({ ...p, areas: { ...p.areas, [area]: v } })); setEstado('cambios'); };

  const guardar = async () => {
    if (!auth.currentUser) return;
    if (!form.animo) return alert('Elige al menos cómo te sentiste este mes.');
    setEstado('guardando');
    try {
      await setDoc(doc(db, 'usuarios', auth.currentUser.uid, 'registroEmocional', clave), {
        animo: form.animo, energia: form.energia, areas: form.areas,
        quePaso: form.quePaso, queAprendi: form.queAprendi, proximoMes: form.proximoMes,
        updatedAt: new Date().toISOString(),
      });
      setEstado('guardado');
    } catch (e) { console.error(e); setEstado('error'); }
  };

  return (
    <div className="proyecto-card bienestar-form">
      <section className="bienestar-bloque">
        <h3>¿Cómo te sentiste este mes?</h3>
        <div className="animo-opciones">
          {NIVELES_ANIMO.map(n => (
            <button key={n.v} className={`animo-btn${form.animo === n.v ? ' active' : ''}`} onClick={() => cambiar({ animo: n.v })}>
              <span className="animo-emoji">{n.emoji}</span>
              <span className="animo-label">{n.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="bienestar-bloque">
        <h3>Tu energía</h3>
        <div className="escala-row">
          {NIVELES_ENERGIA.map((label, i) => (
            <button key={label} className={`escala-btn${form.energia === i + 1 ? ' active' : ''}`} onClick={() => cambiar({ energia: i + 1 })}>{label}</button>
          ))}
        </div>
      </section>

      <section className="bienestar-bloque">
        <h3>Cómo estuvo cada área <span className="bienestar-hint">1 = muy mal · 5 = muy bien</span></h3>
        <div className="areas-grid">
          {AREAS.map(area => (
            <div key={area} className="area-row">
              <span className="area-nombre">{area}</span>
              <div className="area-puntos">
                {[1, 2, 3, 4, 5].map(v => (
                  <button key={v} className={`punto-btn${form.areas[area] === v ? ' active' : ''}${form.areas[area] >= v ? ' lleno' : ''}`}
                    onClick={() => cambiarArea(area, form.areas[area] === v ? 0 : v)} title={`${area}: ${v}`}>{v}</button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {PREGUNTAS.map(p => (
        <section key={p.key} className="bienestar-bloque">
          <h3>{p.label}</h3>
          <textarea className="bienestar-textarea" rows={4} placeholder={p.placeholder}
            value={form[p.key]} onChange={e => cambiar({ [p.key]: e.target.value })} />
        </section>
      ))}

      <div className="bienestar-acciones">
        <span className={`bienestar-estado ${estado}`}>
          {estado === 'guardando' && 'Guardando...'}
          {estado === 'guardado' && '✓ Guardado'}
          {estado === 'cambios' && 'Tienes cambios sin guardar'}
          {estado === 'error' && 'No se pudo guardar. Intenta de nuevo.'}
        </span>
        <button className="btn-primary" onClick={guardar} disabled={estado === 'guardando'}>Guardar registro</button>
      </div>
    </div>
  );
};

// ── Página ──
const Bienestar = () => {
  const hoy = new Date();
  const [sel, setSel] = useState({ año: hoy.getFullYear(), mes: hoy.getMonth() });
  const [registros, setRegistros] = useState({});
  const [cargado, setCargado] = useState(false);

  useEffect(() => {
    if (!auth.currentUser) return;
    const uid = auth.currentUser.uid;
    return onSnapshot(collection(db, 'usuarios', uid, 'registroEmocional'), s => {
      const r = {};
      s.docs.forEach(d => { r[d.id] = d.data(); });
      setRegistros(r);
      setCargado(true);
    });
  }, []);

  const clave = claveMes(sel.año, sel.mes);
  const esMesActual = sel.año === hoy.getFullYear() && sel.mes === hoy.getMonth();

  const irMes = d => setSel(p => {
    let mes = p.mes + d, año = p.año;
    if (mes < 0) { mes = 11; año--; }
    if (mes > 11) { mes = 0; año++; }
    return { año, mes };
  });

  // Últimos 12 meses para el gráfico de evolución
  const ultimos12 = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - 11 + i, 1);
    const k = claveMes(d.getFullYear(), d.getMonth());
    return { k, año: d.getFullYear(), mes: d.getMonth(), r: registros[k] };
  });
  const historial = Object.entries(registros).sort(([a], [b]) => b.localeCompare(a));

  return (
    <div className="proyectos-container">
      <header className="proyectos-header">
        <div>
          <h1 className="page-title">Bienestar</h1>
          <p className="page-subtitle">Tu registro emocional de cada mes. Este espacio es solo tuyo.</p>
        </div>
      </header>

      <div className="periodo-nav bienestar-nav">
        <button className="btn-calendar-nav" onClick={() => irMes(-1)}>‹</button>
        <span className="periodo-label">{MESES[sel.mes]} {sel.año}</span>
        <button className="btn-calendar-nav" onClick={() => irMes(1)} disabled={esMesActual} style={esMesActual ? { opacity: 0.3, cursor: 'default' } : {}}>›</button>
      </div>

      <div className="bienestar-grid">
        {cargado
          ? <FormularioMes key={clave} clave={clave} inicial={registros[clave]} />
          : <div className="proyecto-card"><p className="chart-empty">Cargando...</p></div>}

        <div className="bienestar-lateral">
          <div className="proyecto-card">
            <div className="proyecto-card-header"><h3>Evolución del año</h3></div>
            <div className="evolucion-chart">
              {ultimos12.map(m => (
                <button key={m.k} className={`evolucion-col${m.k === clave ? ' activa' : ''}`} onClick={() => setSel({ año: m.año, mes: m.mes })} title={`${MESES[m.mes]} ${m.año}`}>
                  <span className="evolucion-emoji">{m.r ? emojiAnimo(m.r.animo) : ''}</span>
                  <div className="evolucion-barras">
                    <div className="evolucion-barra animo" style={{ height: `${((m.r?.animo || 0) / 5) * 100}%` }} />
                    <div className="evolucion-barra energia" style={{ height: `${((m.r?.energia || 0) / 5) * 100}%` }} />
                  </div>
                  <span className="evolucion-mes">{MESES_CORTOS[m.mes]}</span>
                </button>
              ))}
            </div>
            <div className="evolucion-leyenda">
              <span><i className="dot animo" /> Ánimo</span>
              <span><i className="dot energia" /> Energía</span>
            </div>
          </div>

          <div className="proyecto-card">
            <div className="proyecto-card-header"><h3>Meses anteriores</h3></div>
            {historial.length === 0 ? (
              <p className="chart-empty">Aún no hay registros. El primero es el de este mes.</p>
            ) : (
              <div className="historial-meses">
                {historial.map(([k, r]) => {
                  const [a, m] = k.split('-').map(Number);
                  return (
                    <button key={k} className={`historial-mes${k === clave ? ' activo' : ''}`} onClick={() => setSel({ año: a, mes: m - 1 })}>
                      <span className="historial-mes-emoji">{emojiAnimo(r.animo)}</span>
                      <span className="historial-mes-info">
                        <strong>{MESES[m - 1]} {a}</strong>
                        {r.proximoMes && <span className="historial-mes-texto">{r.proximoMes}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Bienestar;
