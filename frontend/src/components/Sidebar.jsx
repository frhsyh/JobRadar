import { LayoutDashboard, Search, Bookmark, LogOut, UserCircle } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import logo from '../assets/logo.svg';
import { logout } from '../api/auth';
import styles from './Sidebar.module.css';

const navItems = [
  { label: 'Dashboard', icon: LayoutDashboard, path: '/dashboard' },
  { label: 'Browse Jobs', icon: Search, path: '/jobs' },
  { label: 'Saved Jobs', icon: Bookmark, path: '/saved' },
  { label: 'My Profile', icon: UserCircle, path: '/profile' },
];

export default function Sidebar({ userName = 'User' }) {
  const navigate = useNavigate();
  const location = useLocation();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside className={styles.sidebar}>
      <div className={styles.brand}>
        <img src={logo} alt="JobRadar" className={styles.brandLogo} />
        <span className={styles.brandName}>JobRadar</span>
      </div>

      <nav className={styles.nav}>
        {navItems.map(({ label, icon: Icon, path }) => {
          const active = location.pathname === path;
          return (
            <button
              key={label}
              onClick={() => navigate(path)}
              className={`${styles.navItem} ${active ? styles.navItemActive : ''}`}
            >
              <Icon size={18} />
              {label}
            </button>
          );
        })}
      </nav>

      <div className={styles.userCard}>
        <div className={styles.avatar}>{userName.charAt(0)}</div>
        <div className={styles.userInfo}>
          <div className={styles.userName}>{userName}</div>
        </div>
        <button className={styles.logoutBtn} onClick={handleLogout} title="Log out">
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  );
}
