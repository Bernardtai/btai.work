import { useEffect } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { MyCrewsSplitLayout } from '../components/mycrews/MyCrewsSplitLayout';
import { MyCrewDetailPanel } from '../components/mycrews/MyCrewDetailPanel';
import { PixelButton } from '../components/buttons/PixelButton';
import { useIsDesktop } from '../hooks/useIsDesktop';
import { useLocale } from '../hooks/useLocale';
import { t } from '../i18n';
import {
  APP_HOME_PATH,
  APP_MY_CREWS_PATH,
  myCrewPath,
} from '../lib/routes';
import {
  hydrateMyCrewById,
  hydrateMyCrewsFromApi,
  isApiMyCrewId,
  selectCrew,
  useCrewTestRun,
  useMyCrew,
  useMyCrews,
  type MockUserCrew,
} from '../state/myCrewsStore';

function fallbackCrew(crews: MockUserCrew[]): MockUserCrew | undefined {
  return crews.find((c) => isApiMyCrewId(c.id)) ?? crews[0];
}

export function AppMyCrewDetailPage() {
  const locale = useLocale();
  const navigate = useNavigate();
  const isDesktop = useIsDesktop();
  const { id } = useParams<{ id: string }>();
  const crews = useMyCrews();
  const crew = useMyCrew(id);
  const testRun = useCrewTestRun(id);

  useEffect(() => {
    void hydrateMyCrewsFromApi();
  }, []);

  useEffect(() => {
    if (!id || !isApiMyCrewId(id)) return;
    void hydrateMyCrewById(id);
  }, [id]);

  useEffect(() => {
    if (crew) selectCrew(crew.id);
  }, [crew?.id]);

  if (isDesktop) {
    const selectedCrew = crew ?? fallbackCrew(crews);
    if (!selectedCrew) {
      return <Navigate to={APP_MY_CREWS_PATH} replace />;
    }
    if (!crew) {
      return <Navigate to={myCrewPath(selectedCrew.id)} replace />;
    }
    return <MyCrewsSplitLayout crews={crews} selectedCrew={selectedCrew} />;
  }

  if (!crew || !id) {
    return (
      <section className="mx-auto max-w-lg">
        <p className="ref-type-muted">{t(locale, 'myCrews.notFound')}</p>
        <PixelButton
          variant="secondary"
          className="mt-4"
          type="button"
          onClick={() => navigate(APP_HOME_PATH)}
        >
          {t(locale, 'nav.home')}
        </PixelButton>
      </section>
    );
  }

  return (
    <section className="app-mycrews-mobile-detail w-full">
      <MyCrewDetailPanel
        bare
        crew={crew}
        testRun={testRun}
        onBack={() => navigate(APP_MY_CREWS_PATH)}
      />
    </section>
  );
}
