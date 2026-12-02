import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  Compass,
  Maximize2,
  Microscope,
  X,
  XCircle,
} from 'lucide-react';
import {
  VERIFIED_VISUAL_PLATES,
  matchVerifiedVisualPlates,
  type AiVisualTeachingSpec,
  type VerifiedVisualPlate,
  type VisualNodeRole,
} from '../ai/visual-diagram';

interface Props {
  spec: AiVisualTeachingSpec;
  contextQuery?: string;
  selectedConceptId?: string | null;
  compact?: boolean;
  onFocusConceptQuery?: (query: string) => void;
  onOpenModal?: () => void;
}

const ROLE_META: Record<VisualNodeRole, { label: string; borderClass: string; badgeClass: string }> = {
  origin: {
    label: 'Origin / Input',
    borderClass: 'border-teal-300 bg-teal-50/40',
    badgeClass: 'text-teal-800',
  },
  pathway: {
    label: 'Pathway / Step',
    borderClass: 'border-sky-300 bg-sky-50/40',
    badgeClass: 'text-sky-800',
  },
  target: {
    label: 'Target Structure',
    borderClass: 'border-slate-300 bg-white',
    badgeClass: 'text-slate-700',
  },
  clinical: {
    label: 'Clinical Focus',
    borderClass: 'border-amber-300 bg-amber-50/40',
    badgeClass: 'text-amber-900',
  },
  outcome: {
    label: 'Functional Outcome',
    borderClass: 'border-emerald-300 bg-emerald-50/40',
    badgeClass: 'text-emerald-900',
  },
};

const DIAGRAM_TYPE_LABELS: Record<AiVisualTeachingSpec['diagramType'], string> = {
  pathway_flow: 'Anatomical Pathway Map',
  layered_hierarchy: 'Layered Structure Flow',
  comparison_matrix: 'Differential Comparison',
  mechanism_cascade: 'Mechanism & Clinical Cascade',
};

export default function AiVisualBoard({
  spec,
  contextQuery,
  selectedConceptId,
  compact = false,
  onFocusConceptQuery,
  onOpenModal,
}: Props) {
  const [pickedOption, setPickedOption] = useState<number | null>(null);
  const [enlargedPlate, setEnlargedPlate] = useState<VerifiedVisualPlate | null>(null);

  const resolvedPlates = useMemo(() => {
    const byId = new Map(VERIFIED_VISUAL_PLATES.map((p) => [p.id, p]));
    const explicit = (spec.matchedPlateIds ?? [])
      .map((id) => byId.get(id))
      .filter((p): p is VerifiedVisualPlate => Boolean(p));
    if (explicit.length > 0) return explicit.slice(0, 2);

    const searchText = [
      spec.title,
      spec.subtitle ?? '',
      contextQuery ?? '',
      ...spec.nodes.map((n) => n.label),
    ].join(' ');
    return matchVerifiedVisualPlates(searchText, 2, selectedConceptId);
  }, [spec, contextQuery, selectedConceptId]);

  const edgeByFrom = useMemo(() => {
    const map = new Map<string, Array<{ toId: string; toLabel: string; relation?: string }>>();
    const nodeLabelMap = new Map(spec.nodes.map((n) => [n.id, n.label]));
    for (const e of spec.edges) {
      const toLabel = nodeLabelMap.get(e.toId);
      if (!toLabel) continue;
      const list = map.get(e.fromId) ?? [];
      list.push({ toId: e.toId, toLabel, relation: e.relation });
      map.set(e.fromId, list);
    }
    return map;
  }, [spec.edges, spec.nodes]);

  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white ${compact ? 'p-3' : 'p-4'}`}
      data-testid="ai-visual-board"
    >
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="min-w-0">
          <p className="text-[11px] font-medium text-teal-800">
            {DIAGRAM_TYPE_LABELS[spec.diagramType]}
          </p>
          <h4 className="mt-0.5 text-sm font-semibold leading-snug text-slate-900">
            {spec.title}
          </h4>
          {spec.subtitle && (
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{spec.subtitle}</p>
          )}
        </div>
        {onOpenModal && (
          <button
            type="button"
            onClick={onOpenModal}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            aria-label="Expand visual teaching board"
            data-testid="expand-visual-board-btn"
          >
            <Maximize2 size={12} aria-hidden="true" />
            <span>Expand</span>
          </button>
        )}
      </div>

      {/* Interactive Flow Nodes + Connectors */}
      {spec.nodes.length > 0 && (
        <div
          className={`mt-3 ${
            compact
              ? 'flex flex-col gap-2'
              : 'grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4'
          }`}
        >
          {spec.nodes.map((node, index) => {
            const role = ROLE_META[node.role];
            const outgoing = edgeByFrom.get(node.id) ?? [];
            const isClickable = Boolean(node.conceptQuery && onFocusConceptQuery);

            return (
              <div key={node.id} className="flex flex-col gap-1.5">
                <div className={`flex flex-1 flex-col justify-between rounded-lg border p-2.5 ${role.borderClass}`}>
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className={`font-semibold ${role.badgeClass}`}>
                        {String(index + 1).padStart(2, '0')}. {role.label}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-900">{node.label}</p>
                    {node.detail && (
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-600">
                        {node.detail}
                      </p>
                    )}
                  </div>

                  {isClickable && (
                    <button
                      type="button"
                      onClick={() => onFocusConceptQuery!(node.conceptQuery!)}
                      className="mt-2 inline-flex items-center gap-1 self-start rounded border border-teal-200 bg-white px-2 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50"
                    >
                      <Compass size={11} aria-hidden="true" />
                      <span>Focus 3D</span>
                    </button>
                  )}
                </div>

                {outgoing.length > 0 && compact && (
                  <div className="flex items-center gap-1.5 pl-2 text-[11px] text-slate-500">
                    <ArrowDown size={12} className="shrink-0 text-teal-700" aria-hidden="true" />
                    <span>
                      {outgoing
                        .map((o) => (o.relation ? `${o.relation} → ${o.toLabel}` : o.toLabel))
                        .join(' · ')}
                    </span>
                  </div>
                )}

                {outgoing.length > 0 && !compact && (
                  <div className="flex items-center gap-1 text-[11px] text-slate-500">
                    <ArrowRight size={12} className="shrink-0 text-teal-700" aria-hidden="true" />
                    <span className="truncate">
                      {outgoing[0].relation ? `${outgoing[0].relation} → ` : '→ '}
                      {outgoing[0].toLabel}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Comparison Matrix */}
      {spec.comparison && (
        <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-700">
                <th className="px-2.5 py-2 font-semibold">Feature</th>
                <th className="px-2.5 py-2 font-semibold text-teal-900">
                  {spec.comparison.leftHeading}
                </th>
                <th className="px-2.5 py-2 font-semibold text-slate-900">
                  {spec.comparison.rightHeading}
                </th>
              </tr>
            </thead>
            <tbody>
              {spec.comparison.rows.map((row) => (
                <tr key={row.label} className="border-b border-slate-100 last:border-b-0">
                  <td className="px-2.5 py-2 font-medium text-slate-700">{row.label}</td>
                  <td className="px-2.5 py-2 text-slate-800">{row.left}</td>
                  <td className="px-2.5 py-2 text-slate-700">{row.right}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Matched Verified Histology & Radiology Reference Plates */}
      {resolvedPlates.length > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-700">
            <Microscope size={13} className="text-teal-700" aria-hidden="true" />
            <span>Paired Microanatomy &amp; Imaging Plates</span>
          </p>
          <div className={`mt-2 grid gap-2 ${compact ? 'grid-cols-1' : 'sm:grid-cols-2'}`}>
            {resolvedPlates.map((plate) => (
              <button
                key={plate.id}
                type="button"
                onClick={() => setEnlargedPlate(plate)}
                className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2 text-left transition hover:border-teal-300 hover:bg-white"
              >
                <div className="h-12 w-16 shrink-0 overflow-hidden rounded border border-slate-200 bg-slate-900">
                  <img
                    src={plate.imageUrl}
                    alt={plate.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-semibold text-slate-900">
                    {plate.title}
                  </span>
                  <span className="block truncate text-[10px] text-slate-500">
                    {plate.kind === 'histology' ? 'Histology' : 'Radiology'} · {plate.subtitle}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active Recall Checkpoint */}
      {spec.checkpoint && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
          <p className="text-[11px] font-semibold text-teal-900">Quick Active-Recall Check</p>
          <p className="mt-1 text-xs font-medium text-slate-900">{spec.checkpoint.question}</p>
          <div className="mt-2 flex flex-col gap-1.5">
            {spec.checkpoint.options.map((opt, idx) => {
              const answered = pickedOption !== null;
              const isPicked = pickedOption === idx;
              const isCorrect = idx === spec.checkpoint!.correctIndex;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setPickedOption(idx)}
                  className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition ${
                    answered && isCorrect
                      ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-950'
                      : answered && isPicked && !isCorrect
                        ? 'border-red-400 bg-red-50 text-red-900'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-teal-300'
                  }`}
                >
                  <span>{opt}</span>
                  {answered && isCorrect && (
                    <CheckCircle2 size={14} className="shrink-0 text-emerald-600" />
                  )}
                  {answered && isPicked && !isCorrect && (
                    <XCircle size={14} className="shrink-0 text-red-600" />
                  )}
                </button>
              );
            })}
          </div>
          {pickedOption !== null && (
            <p className="mt-2 text-[11px] leading-relaxed text-slate-700">
              {spec.checkpoint.explanation}
            </p>
          )}
        </div>
      )}

      {/* Lightbox for Enlarged Histology/Radiology Plate */}
      {enlargedPlate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={enlargedPlate.title}
        >
          <div className="max-w-xl rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
            <div className="mb-2 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-teal-800">
                  {enlargedPlate.kind === 'histology' ? 'Histology Micrograph' : 'Radiology Reference'}
                </p>
                <h5 className="text-sm font-semibold text-slate-900">{enlargedPlate.title}</h5>
              </div>
              <button
                type="button"
                onClick={() => setEnlargedPlate(null)}
                className="rounded-md border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                aria-label="Close plate preview"
              >
                <X size={16} />
              </button>
            </div>
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950">
              <img
                src={enlargedPlate.imageUrl}
                alt={enlargedPlate.title}
                referrerPolicy="no-referrer"
                className="max-h-[60vh] w-full object-contain"
              />
            </div>
            <p className="mt-2 text-[11px] text-slate-600">
              {enlargedPlate.subtitle} · {enlargedPlate.credit}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
