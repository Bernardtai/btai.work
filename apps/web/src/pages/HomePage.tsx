import { TaskPromptCard } from '../components/home/TaskPromptCard';
import { RecentWorkSection } from '../components/home/RecentWorkSection';
import { HomeShowcaseSection } from '../components/home/HomeShowcaseSection';
import { OfficialCrewReference } from '../components/home/OfficialCrewReference';
import { useIsDesktop } from '../hooks/useIsDesktop';

/**
 * Home / Studio landing — full-viewport snap sections.
 * Desktop: snap chat ↔ recent; showcase + official examples are free-scroll.
 * Mobile: chat → recent work → official example gallery.
 */
export function HomePage() {
  const isDesktop = useIsDesktop();

  return (
    <div
      className={`app-home app-home--snap${isDesktop ? ' app-home--desktop' : ' app-home--mobile'}`}
      data-testid="home-page"
    >
      <section
        className="app-home-section app-home-section--chat app-home-section--snap"
        data-testid="home-section-chat"
        aria-label="chat"
      >
        <TaskPromptCard />
      </section>

      <section
        className="app-home-section app-home-section--recent app-home-section--snap"
        data-testid="home-section-recent"
        aria-label="recent"
      >
        <div className="app-home-section-inner">
          <RecentWorkSection />
        </div>
      </section>

      <section
        className="app-home-section app-home-section--reference app-home-section--free"
        data-testid="home-section-reference"
        aria-label="reference"
      >
        <div className="app-home-section-inner app-home-section-inner--wide">
          <OfficialCrewReference />
          {isDesktop ? <HomeShowcaseSection /> : null}
        </div>
      </section>
    </div>
  );
}
