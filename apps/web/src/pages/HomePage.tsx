import { TaskPromptCard } from '../components/home/TaskPromptCard';
import { RecentCrewsGrid } from '../components/home/RecentCrewsGrid';
import { DesktopDownloadCard } from '../components/home/DesktopDownloadCard';
import { SocialLinksRow } from '../components/home/SocialLinksRow';

export function HomePage() {
  return (
    <div className="app-home">
      <section className="app-home-hero">
        <TaskPromptCard />
      </section>
      <section className="app-home-below">
        <RecentCrewsGrid />
        <DesktopDownloadCard />
        <SocialLinksRow />
      </section>
    </div>
  );
}
