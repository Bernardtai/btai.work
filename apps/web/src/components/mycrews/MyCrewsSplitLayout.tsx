import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SectionHeader } from '../patterns/SectionHeader';
import { ShowcaseDialog } from '../showcase/ShowcaseDialog';
import { MyCrewListPanel, type MyCrewFilterId } from './MyCrewListPanel';
import { MyCrewDetailPanel } from './MyCrewDetailPanel';
import { PixelButton } from '../buttons/PixelButton';
import { TextInput, TextArea } from '../forms/FormFields';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { myCrewPath } from '../../lib/routes';
import { cn } from '../../lib/utils';
import {
  addCrewViaApi,
  hydrateMyCrewsFromApi,
  selectCrew,
  useCrewTestRun,
  type MockUserCrew,
  type MockVisibility,
} from '../../state/myCrewsStore';

const ICON_PRESETS = ['🎬', '❄️', '📄', '🎨', '✨', '🚀', '🎧', '🧩'] as const;

type MyCrewsSplitLayoutProps = {
  crews: MockUserCrew[];
  selectedCrew: MockUserCrew;
};

export function MyCrewsSplitLayout({
  crews,
  selectedCrew,
}: MyCrewsSplitLayoutProps) {
  const locale = useLocale();
  const navigate = useNavigate();
  const testRun = useCrewTestRun(selectedCrew.id);

  const [filter, setFilter] = useState<MyCrewFilterId>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [icon, setIcon] = useState<string>('🎬');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [visibility, setFormVisibility] = useState<MockVisibility>('private');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    void hydrateMyCrewsFromApi();
  }, []);

  const filtered = useMemo(() => {
    if (filter === 'all') return crews;
    return crews.filter((crew) => crew.visibility === filter);
  }, [crews, filter]);

  function resetForm() {
    setIcon('🎬');
    setName('');
    setDesc('');
    setFormVisibility('private');
  }

  async function handleCreate() {
    const trimmed = name.trim();
    if (!trimmed || creating) return;
    setCreating(true);
    try {
      const crew = await addCrewViaApi({
        icon,
        name: trimmed,
        desc: desc.trim() || t(locale, 'myCrews.defaultDesc'),
        visibility,
      });
      setDialogOpen(false);
      resetForm();
      navigate(myCrewPath(crew.id), { replace: true });
    } finally {
      setCreating(false);
    }
  }

  function handleSelectCrew(crewId: string) {
    selectCrew(crewId);
    navigate(myCrewPath(crewId), { replace: true });
  }

  return (
    <div className="app-mycrews app-mycrews-split w-full">
      <section className="app-mycrews-body ref-workflow-grid">
        <header className="app-mycrews-list-header">
          <SectionHeader
            title={t(locale, 'myCrews.title')}
            trailing={
              <span className="ref-screen-count">
                {`${filtered.length} ${t(locale, 'myCrews.countUnit')}`}
              </span>
            }
          />
        </header>

        <MyCrewListPanel
          bare
          className="app-mycrews-list"
          crews={filtered}
          selectedCrewId={selectedCrew.id}
          filter={filter}
          onFilterChange={setFilter}
          onSelectCrew={handleSelectCrew}
          onAddCrew={() => setDialogOpen(true)}
        />

        <MyCrewDetailPanel
          bare
          className="app-mycrews-detail"
          crew={selectedCrew}
          testRun={testRun}
        />
      </section>

      <ShowcaseDialog
        open={dialogOpen}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) resetForm();
        }}
        title={t(locale, 'myCrews.createTitle')}
        description={t(locale, 'myCrews.createDesc')}
      >
        <div className="mt-4 grid gap-3">
          <div>
            <span className="ref-type-muted mb-1 block text-sm">
              {t(locale, 'myCrews.fieldIcon')}
            </span>
            <div className="flex flex-wrap gap-2">
              {ICON_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={cn(
                    'flex size-10 items-center justify-center rounded-[0.9rem] border text-xl',
                    icon === preset
                      ? 'border-[var(--ref-purple)] bg-[rgb(138_85_245/0.12)]'
                      : 'border-[var(--ref-line)] bg-[var(--ref-surface-raised)]',
                  )}
                  aria-label={preset}
                  aria-pressed={icon === preset}
                  onClick={() => setIcon(preset)}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>
          <TextInput
            label={t(locale, 'myCrews.fieldName')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t(locale, 'myCrews.namePlaceholder')}
            autoFocus
          />
          <TextArea
            label={t(locale, 'myCrews.fieldDesc')}
            value={desc}
            onChange={(event) => setDesc(event.target.value)}
            placeholder={t(locale, 'myCrews.descPlaceholder')}
          />
          <div>
            <span className="ref-type-muted mb-1 block text-sm">
              {t(locale, 'myCrews.fieldVisibility')}
            </span>
            <div className="flex flex-wrap gap-2">
              {(['private', 'public'] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={cn(
                    'ref-filter mycrews-format-chip',
                    visibility === value && 'mycrews-format-chip--selected',
                  )}
                  aria-pressed={visibility === value}
                  onClick={() => setFormVisibility(value)}
                >
                  {value === 'private'
                    ? t(locale, 'myCrews.visibilityPrivate')
                    : t(locale, 'myCrews.visibilityPublic')}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="ref-dialog-actions ref-dialog-actions--spread">
          <button
            className="ref-dialog-ghost"
            type="button"
            onClick={() => {
              setDialogOpen(false);
              resetForm();
            }}
          >
            {t(locale, 'common.close')}
          </button>
          <PixelButton type="button" disabled={!name.trim() || creating} onClick={() => void handleCreate()}>
            {t(locale, 'myCrews.createSubmit')}
          </PixelButton>
        </div>
      </ShowcaseDialog>
    </div>
  );
}
