import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { download, get, post } from '../api';
import Markdown from '../components/Markdown';

/**
 * Revisión consolidada + consistencia + documentos finales (Sprint 10).
 * Bloquea la generación si hay etapas sin aprobar, pendientes bloqueantes
 * o contradicciones entre etapas.
 */
export default function Review({ project, onChange }) {
  const [review, setReview] = useState(null);
  const [docs, setDocs] = useState([]);
  const [open, setOpen] = useState('SPECIFICATION');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const canWrite = project.myRole !== 'VIEWER';
  const isOwner = project.myRole === 'OWNER';

  const load = async () => {
    try {
      const [r, d] = await Promise.all([get(`/projects/${project.id}/review`), get(`/projects/${project.id}/documents`)]);
      setReview(r);
      setDocs(d.documents);
    } catch (err) {
      setError(err.message);
    }
  };
  useEffect(() => {
    load();
  }, [project.id]);

  const check = async () => {
    setBusy('check');
    setError('');
    try {
      setReview(await post(`/projects/${project.id}/review/consistency`));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const generate = async () => {
    setBusy('docs');
    setError('');
    try {
      await post(`/projects/${project.id}/documents/generate`);
      await load();
      onChange();
    } catch (err) {
      setError(err.body?.blockers ? `${err.message}: ${err.body.blockers.map((b) => b.message).join('; ')}` : err.message);
    } finally {
      setBusy('');
    }
  };

  if (!review) return <p className="muted">{error || 'Cargando revisión…'}</p>;
  const doc = docs.find((d) => d.kind === open);

  return (
    <section className="review">
      <header className="stage-head">
        <div>
          <h2>Revisión final</h2>
          <p className="muted">Todas las decisiones en un solo lugar. Los documentos finales se generan cuando no queda nada pendiente ni contradictorio.</p>
        </div>
        <div className="stage-actions">
          {canWrite && <button className="btn" onClick={check} disabled={Boolean(busy)}>{busy === 'check' ? 'Validando…' : 'Validar consistencia'}</button>}
          {isOwner && (
            <button className="btn primary" onClick={generate} disabled={Boolean(busy) || !review.canGenerate}>
              {busy === 'docs' ? 'Generando documentos…' : docs.length ? 'Regenerar documentos' : 'Generar documentos'}
            </button>
          )}
        </div>
      </header>
      {error && <p className="notice error" role="alert">{error}</p>}

      <div className={`gate ${review.canGenerate ? 'gate-open' : 'gate-closed'}`}>
        {review.canGenerate
          ? 'Todo listo: no hay pendientes, bloqueantes ni inconsistencias.'
          : `${review.blockers.length} ${review.blockers.length === 1 ? 'impedimento' : 'impedimentos'} para generar los documentos finales.`}
      </div>

      <div className="review-grid">
        <div>
          <h3 className="h3">Estado por etapa</h3>
          <ol className="review-stages">
            {review.stages.map((s) => (
              <li key={s.key} className={s.status === 'APPROVED' && !s.outdated ? 'done' : ''}>
                <Link to={`../stage/${s.key}`} relative="path">{s.title}</Link>
                <span className="small muted">
                  {s.outdated ? ' desactualizada' : s.status === 'APPROVED' ? ` aprobada (v${s.approvedVersion})` : ' sin aprobar'}
                </span>
                {s.pending.length > 0 && (
                  <ul className="small">
                    {s.pending.map((i) => <li key={i.id} className={i.type}>{i.type === 'blocking' ? <strong>Bloqueante: </strong> : <span className="muted">Abierta: </span>}{i.label}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h3 className="h3">Consistencia entre etapas</h3>
          {review.aiCheck ? (
            <p className="small muted">
              Última validación con IA: {new Date(review.aiCheck.checkedAt).toLocaleString('es-CL')}
              {!review.aiCheck.upToDate && ' (desactualizada: hubo cambios después)'}
            </p>
          ) : (
            <p className="small muted">Todavía no se valida la consistencia con IA.</p>
          )}
          {[...review.issues, ...(review.aiCheck?.issues || [])].length === 0 ? (
            <p className="small">Sin contradicciones detectadas.</p>
          ) : (
            <ul className="issues">
              {[...review.issues, ...(review.aiCheck?.issues || [])].map((i, k) => (
                <li key={k} className={i.severity}>
                  <span className="sev">{i.severity === 'error' ? 'Contradicción' : 'Sugerencia'}</span> {i.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {docs.length > 0 && (
        <section className="docs">
          <div className="side-tabs" role="tablist">
            {[
              ['SPECIFICATION', 'Especificación del producto'],
              ['ARCHITECTURE', 'Arquitectura definitiva'],
            ].map(([k, label]) => (
              <button key={k} role="tab" aria-selected={open === k} className={open === k ? 'active' : ''} onClick={() => setOpen(k)}>{label}</button>
            ))}
            {doc && (
              <button className="btn small doc-dl" onClick={() => download(`/projects/${project.id}/documents/${open}/download`, `${open}.md`)}>
                Descargar .md
              </button>
            )}
          </div>
          {doc && (
            <>
              <p className="small muted">Generado el {new Date(doc.createdAt).toLocaleString('es-CL')}</p>
              <Markdown>{doc.content}</Markdown>
            </>
          )}
        </section>
      )}
    </section>
  );
}
