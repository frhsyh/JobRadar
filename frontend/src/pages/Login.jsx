import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Mail, Lock, LogIn, Loader2 } from 'lucide-react';
import logo from '../assets/logo.svg';
import { login, saveAuth } from '../api/auth';
import styles from './Login.module.css';

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await login({ email, password });
      saveAuth(data);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.brand}>
        <img src={logo} alt="JobRadar logo" className={styles.brandLogo} />
        <span className={styles.brandName}>JobRadar</span>
      </div>

      <div className={styles.card}>
        <h1 className={styles.title}>Welcome back! 👋</h1>
        <p className={styles.subtitle}>
          Sign in to find your perfect job match
        </p>

        <form onSubmit={handleSubmit} className={styles.form}>
          <label className={styles.label} htmlFor="email">Email address</label>
          <div className={styles.inputWrap}>
            <Mail size={18} className={styles.inputIcon} />
            <input
              id="email"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className={styles.input}
            />
          </div>

          <label className={styles.label} htmlFor="password">Password</label>
          <div className={styles.inputWrap}>
            <Lock size={18} className={styles.inputIcon} />
            <input
              id="password"
              type="password"
              placeholder="••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className={styles.input}
            />
          </div>

          <button type="submit" className={styles.submitBtn} disabled={loading}>
            {loading ? <Loader2 size={18} className={styles.spin} /> : <LogIn size={18} />}
            {loading ? 'Signing in...' : 'Sign in'}
          </button>

          {error && <p className={styles.errorText}>{error}</p>}
        </form>

        <p className={styles.footerText}>
          Don't have an account?{' '}
          <Link to="/register" className={styles.footerLink}>
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
