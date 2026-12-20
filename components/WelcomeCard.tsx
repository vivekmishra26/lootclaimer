import { Icon } from './Icon.tsx';

interface WelcomeCardProps {
  onDismiss: () => void;
}

export function WelcomeCard({ onDismiss }: WelcomeCardProps) {
  return (
    <aside className="welcome" aria-label="Welcome">
      <div className="welcome-icon" aria-hidden="true">
        <Icon name="gift" size={20} />
      </div>
      <div className="welcome-body">
        <p className="welcome-title">Welcome</p>
        <p className="welcome-text">Log in to your stores in this browser, then press Claim now.</p>
      </div>
      <button type="button" className="icon-btn" onClick={onDismiss} aria-label="Dismiss welcome card">
        <Icon name="x" />
      </button>
    </aside>
  );
}
