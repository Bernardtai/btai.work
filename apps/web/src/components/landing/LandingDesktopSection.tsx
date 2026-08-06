import {
  BarChart3,
  Bot,
  Camera,
  FileText,
  Image,
  Mic,
  Monitor,
  Palette,
  PenTool,
  Sparkles,
  Video,
  WandSparkles,
  Zap,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useLocale } from '../../hooks/useLocale';
import { t } from '../../i18n';
import { LandingSectionHeader } from './LandingSectionHeader';

const desktopTools = [
  { id: 'wand', icon: WandSparkles, color: '#8759f0', top: '12%', left: '22%', rotate: -14 },
  { id: 'sparkles', icon: Sparkles, color: '#be8cff', top: '16%', left: '58%', rotate: 8 },
  { id: 'file', icon: FileText, color: '#4da8ff', top: '24%', left: '36%', rotate: 12 },
  { id: 'image', icon: Image, color: '#12a678', top: '20%', left: '74%', rotate: -6 },
  { id: 'palette', icon: Palette, color: '#ff8a2c', top: '34%', left: '12%', rotate: 10 },
  { id: 'bot', icon: Bot, color: '#6554db', top: '38%', left: '48%', rotate: -9 },
  { id: 'pen', icon: PenTool, color: '#f07178', top: '46%', left: '70%', rotate: -11 },
  { id: 'mic', icon: Mic, color: '#ff9a5c', top: '52%', left: '26%', rotate: 7 },
  { id: 'video', icon: Video, color: '#0fc28b', top: '58%', left: '54%', rotate: -8 },
  { id: 'chart', icon: BarChart3, color: '#8a55f5', top: '66%', left: '16%', rotate: 6 },
  { id: 'camera', icon: Camera, color: '#4da8ff', top: '72%', left: '64%', rotate: -12 },
  { id: 'zap', icon: Zap, color: '#ffc85a', top: '80%', left: '40%', rotate: 14 },
] as const;

export function LandingDesktopSection() {
  const locale = useLocale();

  return (
    <section className="ref-landing-section" aria-labelledby="landing-desktop-title">
      <LandingSectionHeader
        eyebrow={
          <>
            <Monitor aria-hidden />
            {t(locale, 'landing.desktop.eyebrow')}
          </>
        }
        title={t(locale, 'landing.desktop.title')}
        copy={t(locale, 'landing.desktop.copy')}
        titleId="landing-desktop-title"
      />

      <div className="ref-feature ref-landing-roadmap-card" aria-label={t(locale, 'landing.desktop.title')}>
        <span className="ref-landing-coming-soon">{t(locale, 'landing.desktop.comingSoon')}</span>
        <div className="ref-feature-tools" aria-hidden>
          {desktopTools.map((tool, index) => {
            const ToolIcon = tool.icon;
            return (
              <span
                className="ref-feature-tool-icon"
                key={tool.id}
                style={{
                  top: tool.top,
                  left: tool.left,
                  animationDelay: `${index * 0.22}s`,
                }}
              >
                <span
                  className="ref-feature-tool-glyph"
                  style={{
                    color: tool.color,
                    transform: `rotate(${tool.rotate}deg)`,
                  }}
                >
                  <ToolIcon />
                </span>
              </span>
            );
          })}
        </div>
        <h3 className="ref-landing-roadmap-title">{t(locale, 'landing.desktop.title')}</h3>
        <p>{t(locale, 'landing.desktop.pwaNote')}</p>
        <Link to="/login" className="ref-white-button ref-feature-cta ref-inline">
          {t(locale, 'landing.desktop.cta')}
        </Link>
      </div>
    </section>
  );
}
