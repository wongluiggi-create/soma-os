import { useState, useEffect } from 'react';
import { auth, db } from '../firebase';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy } from 'firebase/firestore';
import './Proyectos.css';
import './Lectura.css';

const ESTADOS = [
  { value: 'leyendo',   label: 'Leyendo' },
  { value: 'pendiente', label: 'Por leer' },
  { value: 'leido',     label: 'Leídos' },
];

const hoyLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const formatFecha = iso => iso ? new Date(iso + 'T12:00:00').toLocaleDateString('es-CL', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

const FORM_VACIO = { titulo: '', autor: '', paginas: '', estado: 'leyendo' };

const Estrellas = ({ valor = 0, onChange }) => (
  <div className="libro-estrellas">
    {[1, 2, 3, 4, 5].map(n => (
      <button key={n} className={`estrella${valor >= n ? ' llena' : ''}`} onClick={() => onChange(valor === n ? 0 : n)} title={`${n} de 5`}>★</button>
    ))}
  </div>
);

const Lectura = () => {
  const [libros, setLibros] = useState([]);
  const [filtro, setFiltro] = useState('leyendo');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(FORM_VACIO);
  const [abiertos, setAbiertos] = useState({});
  const [notasEdit, setNotasEdit] = useState({});
  const [paginaEdit, setPaginaEdit] = useState({});
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  useEffect(() => {
    if (!auth.currentUser) return;
    const q = query(collection(db, 'usuarios', auth.currentUser.uid, 'libros'), orderBy('createdAt', 'desc'));
    return onSnapshot(q, s => setLibros(s.docs.map(d => ({ id: d.id, ...d.data() }))));
  }, []);

  const refLibro = id => doc(db, 'usuarios', auth.currentUser.uid, 'libros', id);
  const añoActual = String(new Date().getFullYear());
  const leidosEsteAño = libros.filter(l => l.estado === 'leido' && (l.fechaFin || '').startsWith(añoActual)).length;
  const paginasEsteAño = libros.filter(l => l.estado === 'leido' && (l.fechaFin || '').startsWith(añoActual)).reduce((s, l) => s + (l.paginas || 0), 0);
  const contar = estado => libros.filter(l => l.estado === estado).length;

  const librosVisibles = libros
    .filter(l => l.estado === filtro)
    .sort((a, b) => filtro === 'leido' ? (b.fechaFin || '').localeCompare(a.fechaFin || '') : 0);

  const crearLibro = async () => {
    if (!form.titulo.trim()) return alert('El título es obligatorio.');
    if (!auth.currentUser) return;
    const paginas = parseInt(form.paginas) || 0;
    const hoy = hoyLocal();
    await addDoc(collection(db, 'usuarios', auth.currentUser.uid, 'libros'), {
      titulo: form.titulo.trim(), autor: form.autor.trim(), paginas,
      paginaActual: form.estado === 'leido' ? paginas : 0,
      estado: form.estado, valoracion: 0, notas: '',
      fechaInicio: form.estado === 'pendiente' ? null : hoy,
      fechaFin: form.estado === 'leido' ? hoy : null,
      createdAt: new Date().toISOString(),
    });
    setFiltro(form.estado);
    setForm(FORM_VACIO);
    setIsModalOpen(false);
  };

  const cambiarEstado = async (libro, estado) => {
    const cambios = { estado };
    if (estado === 'leyendo' && !libro.fechaInicio) cambios.fechaInicio = hoyLocal();
    if (estado === 'leido') { cambios.fechaFin = hoyLocal(); if (libro.paginas) cambios.paginaActual = libro.paginas; }
    if (estado !== 'leido') cambios.fechaFin = null;
    await updateDoc(refLibro(libro.id), cambios);
  };

  const guardarPagina = async libro => {
    const valor = paginaEdit[libro.id];
    if (valor === undefined) return;
    let n = Math.max(parseInt(valor) || 0, 0);
    if (libro.paginas) n = Math.min(n, libro.paginas);
    await updateDoc(refLibro(libro.id), { paginaActual: n });
    setPaginaEdit(p => { const c = { ...p }; delete c[libro.id]; return c; });
  };

  const guardarNotas = async libro => {
    const valor = notasEdit[libro.id];
    if (valor === undefined || valor === libro.notas) return;
    await updateDoc(refLibro(libro.id), { notas: valor });
  };

  const eliminarLibro = async id => {
    await deleteDoc(refLibro(id));
    setConfirmDeleteId(null);
  };

  return (
    <div className="proyectos-container">
      <header className="proyectos-header">
        <div>
          <h1 className="page-title">Lectura</h1>
          <p className="page-subtitle">Los libros que lees, los que quieres leer y lo que te dejaron.</p>
        </div>
        <button className="btn-prominent" onClick={() => setIsModalOpen(true)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Nuevo libro
        </button>
      </header>

      <div className="lectura-resumen">
        <div className="lectura-stat"><span className="lectura-stat-num">{contar('leyendo')}</span><span className="lectura-stat-label">Leyendo</span></div>
        <div className="lectura-stat"><span className="lectura-stat-num">{leidosEsteAño}</span><span className="lectura-stat-label">Leídos en {añoActual}</span></div>
        <div className="lectura-stat"><span className="lectura-stat-num">{paginasEsteAño.toLocaleString('es-CL')}</span><span className="lectura-stat-label">Páginas en {añoActual}</span></div>
        <div className="lectura-stat"><span className="lectura-stat-num">{contar('pendiente')}</span><span className="lectura-stat-label">Por leer</span></div>
      </div>

      <div className="periodo-tabs lectura-tabs">
        {ESTADOS.map(e => (
          <button key={e.value} className={`btn-periodo${filtro === e.value ? ' active' : ''}`} onClick={() => setFiltro(e.value)}>
            {e.label} <span className="lectura-tab-count">{contar(e.value)}</span>
          </button>
        ))}
      </div>

      {librosVisibles.length === 0 ? (
        <p className="chart-empty">
          {filtro === 'leyendo' && 'No estás leyendo ningún libro. Agrega uno con "Nuevo libro".'}
          {filtro === 'pendiente' && 'Tu lista de libros por leer está vacía.'}
          {filtro === 'leido' && 'Aún no marcas libros como leídos.'}
        </p>
      ) : (
        <div className="lectura-grid">
          {librosVisibles.map(libro => {
            const pct = libro.paginas ? Math.min(Math.round(((libro.paginaActual || 0) / libro.paginas) * 100), 100) : 0;
            const notas = notasEdit[libro.id] ?? libro.notas ?? '';
            return (
              <div key={libro.id} className="proyecto-card libro-card">
                <div className="libro-header">
                  <div className="libro-titulos">
                    <h3>{libro.titulo}</h3>
                    {libro.autor && <span className="libro-autor">{libro.autor}</span>}
                  </div>
                  {confirmDeleteId === libro.id ? (
                    <div className="confirm-delete-inline">
                      <span>¿Eliminar?</span>
                      <button className="btn-confirm-yes" onClick={() => eliminarLibro(libro.id)}>Sí</button>
                      <button className="btn-confirm-no" onClick={() => setConfirmDeleteId(null)}>No</button>
                    </div>
                  ) : (
                    <button className="btn-icon-action delete-icon" title="Eliminar libro" onClick={() => setConfirmDeleteId(libro.id)}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                    </button>
                  )}
                </div>

                {libro.estado === 'leyendo' && (
                  <div className="proyecto-progress">
                    <div className="progress-info">
                      <span className="libro-pagina">
                        Página{' '}
                        <input type="number" min="0" className="libro-pagina-input"
                          value={paginaEdit[libro.id] ?? libro.paginaActual ?? 0}
                          onChange={e => setPaginaEdit(p => ({ ...p, [libro.id]: e.target.value }))}
                          onBlur={() => guardarPagina(libro)}
                          onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
                        {libro.paginas ? ` de ${libro.paginas}` : ''}
                      </span>
                      {libro.paginas > 0 && <span>{pct}%</span>}
                    </div>
                    {libro.paginas > 0 && (
                      <div className="progress-bar-bg"><div className="progress-bar-fill" style={{ width: `${pct}%`, backgroundColor: 'var(--soma-yellow)' }} /></div>
                    )}
                  </div>
                )}

                {libro.estado === 'leido' && (
                  <div className="libro-leido-row">
                    <Estrellas valor={libro.valoracion} onChange={v => updateDoc(refLibro(libro.id), { valoracion: v })} />
                    <span className="libro-fecha">Terminado el {formatFecha(libro.fechaFin)}</span>
                  </div>
                )}

                <div className="libro-acciones">
                  {libro.estado === 'pendiente' && <button className="btn-add-tarea" style={{ margin: 0 }} onClick={() => cambiarEstado(libro, 'leyendo')}>Empezar a leer</button>}
                  {libro.estado === 'leyendo' && <button className="btn-add-tarea" style={{ margin: 0 }} onClick={() => cambiarEstado(libro, 'leido')}>✓ Lo terminé</button>}
                  {libro.estado === 'leyendo' && <button className="btn-add-tarea" style={{ margin: 0 }} onClick={() => cambiarEstado(libro, 'pendiente')}>Dejar para después</button>}
                  {libro.estado === 'leido' && <button className="btn-add-tarea" style={{ margin: 0 }} onClick={() => cambiarEstado(libro, 'leyendo')}>Volver a leer</button>}
                  <button className="btn-add-tarea libro-notas-toggle" style={{ margin: 0 }} onClick={() => setAbiertos(p => ({ ...p, [libro.id]: !p[libro.id] }))}>
                    {abiertos[libro.id] ? 'Ocultar notas' : `Notas${libro.notas ? ' ✎' : ''}`}
                  </button>
                </div>

                {abiertos[libro.id] && (
                  <textarea className="libro-notas" rows={5} placeholder="Ideas clave, frases que te marcaron, qué vas a aplicar..."
                    value={notas}
                    onChange={e => setNotasEdit(p => ({ ...p, [libro.id]: e.target.value }))}
                    onBlur={() => guardarNotas(libro)} />
                )}
              </div>
            );
          })}
        </div>
      )}

      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h2>Nuevo libro</h2>
            <div className="modal-form">
              <div className="input-group">
                <label>Título</label>
                <input type="text" value={form.titulo} onChange={e => setForm(p => ({ ...p, titulo: e.target.value }))} placeholder="Ej. Hábitos atómicos" autoFocus />
              </div>
              <div className="input-group">
                <label>Autor (opcional)</label>
                <input type="text" value={form.autor} onChange={e => setForm(p => ({ ...p, autor: e.target.value }))} placeholder="Ej. James Clear" />
              </div>
              <div className="fecha-inputs-row">
                <div className="input-group">
                  <label>Páginas (opcional)</label>
                  <input type="number" min="0" value={form.paginas} onChange={e => setForm(p => ({ ...p, paginas: e.target.value }))} placeholder="0" />
                </div>
                <div className="input-group">
                  <label>Estado</label>
                  <select className="modal-select" value={form.estado} onChange={e => setForm(p => ({ ...p, estado: e.target.value }))}>
                    <option value="leyendo">Leyendo</option>
                    <option value="pendiente">Por leer</option>
                    <option value="leido">Ya lo leí</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button className="btn-secondary" onClick={() => { setIsModalOpen(false); setForm(FORM_VACIO); }}>Cancelar</button>
              <button className="btn-primary" onClick={crearLibro}>Guardar libro</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Lectura;
