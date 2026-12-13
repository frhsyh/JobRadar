import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Mail, MapPin, Briefcase, CheckCircle2, Loader2, Save, Star } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import {
  getAllSkills,
  getMe,
  getMySkills,
  getToken,
  logout,
  saveMySkills,
  updateAccount,
  updateProfile,
} from '../api/auth';
import styles from './Profile.module.css';

const WORK_TYPES = ['Remote', 'Hybrid', 'On-site'];
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];
const LOCATIONS = ['Selangor', 'Kuala Lumpur', 'Penang', 'Johor', 'Perak', 'Sabah', 'Sarawak', 'Melaka', 'Negeri Sembilan', 'Pahang', 'Kedah', 'Kelantan', 'Terengganu', 'Perlis', 'Putrajaya', 'Labuan'];

const acctInputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '11px 14px',
  border: '1.5px solid var(--color-border, #e2e8f0)',
  borderRadius: 'var(--radius-md, 10px)',
  fontSize: '0.9rem',
  background: '#FBFAFE',
  color: 'var(--color-text, #1e293b)',
};

export default function Profile() {
  const navigate = useNavigate();
  const token = getToken();

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Skills state
  const [allSkills, setAllSkills] = useState({});
  const [mySkillIds, setMySkillIds] = useState(new Set());
  const [savingSkills, setSavingSkills] = useState(false);
  const [skillsSaved, setSkillsSaved] = useState(false);
  const [skillsError, setSkillsError] = useState('');

  // Preferences state
  const [prefs, setPrefs] = useState({
    preferred_work_type: 'Remote',
    employment_types: [],
    preferred_location: '',
    expected_salary_min: '',
    expected_salary_max: '',
  });
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);
  const [prefsError, setPrefsError] = useState('');

  // Account (name + email) state
  const [account, setAccount] = useState({ fullName: '', email: '' });
  const [savingAccount, setSavingAccount] = useState(false);
  const [accountSaved, setAccountSaved] = useState(false);
  const [accountError, setAccountError] = useState('');

  useEffect(() => {
    const token = getToken();
    Promise.all([
      getMe(token),
      getAllSkills(token),
      getMySkills(token),
    ])
      .then(([meData, allData, myData]) => {
        setUser(meData.user);
        setAccount({ fullName: meData.user.full_name || '', email: meData.user.email || '' });
        setPrefs({
          preferred_work_type: meData.user.preferred_work_type || 'Remote',
          employment_types: meData.user.employment_types || [],
          preferred_location: meData.user.preferred_location || '',
          expected_salary_min: meData.user.expected_salary_min || '',
          expected_salary_max: meData.user.expected_salary_max || '',
        });

        const grouped = {};
        for (const skill of allData.skills || []) {
          if (!grouped[skill.category]) grouped[skill.category] = [];
          grouped[skill.category].push(skill);
        }
        setAllSkills(grouped);
        setMySkillIds(new Set((myData.skills || []).map(s => s.skill_id)));
      })
      .catch(() => { logout(); navigate('/login'); })
      .finally(() => setLoading(false));
  }, [navigate]);

  const toggleSkill = (skillId) => {
    setMySkillIds(prev => {
      const next = new Set(prev);
      if (next.has(skillId)) next.delete(skillId);
      else next.add(skillId);
      return next;
    });
    setSkillsSaved(false);
    setSkillsError('');
  };

  const handleSaveSkills = async () => {
    setSavingSkills(true);
    setSkillsSaved(false);
    setSkillsError('');
    try {
      await saveMySkills(Array.from(mySkillIds), token);
      setSkillsSaved(true);
    } catch (err) {
      setSkillsError(err.message || 'Could not save skills.');
    } finally {
      setSavingSkills(false);
    }
  };

  const handleSaveAccount = async () => {
    setSavingAccount(true);
    setAccountSaved(false);
    setAccountError('');
    try {
      const data = await updateAccount(account, token);
      setAccount(data.user);
      setUser((u) => ({ ...u, full_name: data.user.fullName, email: data.user.email }));
      setAccountSaved(true);
    } catch (err) {
      setAccountError(err.message || 'Could not save.');
    } finally {
      setSavingAccount(false);
    }
  };

  const handleSavePrefs = async () => {
    setPrefsSaved(false);
    setPrefsError('');

    if (
      prefs.expected_salary_min &&
      prefs.expected_salary_max &&
      Number(prefs.expected_salary_max) < Number(prefs.expected_salary_min)
    ) {
      setPrefsError('Maximum salary cannot be less than minimum salary.');
      return;
    }

    setSavingPrefs(true);
    try {
      await updateProfile(prefs, token);
      setPrefsSaved(true);
    } catch (err) {
      setPrefsError(err.message || 'Could not save preferences.');
    } finally {
      setSavingPrefs(false);
    }
  };

  const toggleEmploymentType = (employmentType) => {
    setPrefs((current) => ({
      ...current,
      employment_types: current.employment_types.includes(employmentType)
        ? current.employment_types.filter((type) => type !== employmentType)
        : [...current.employment_types, employmentType],
    }));
    setPrefsSaved(false);
    setPrefsError('');
  };

  if (loading) return (
    <div className={styles.loadingPage}>
      <Loader2 size={32} className={styles.spin} />
    </div>
  );

  return (
    <div className={styles.page}>
      <Sidebar
        userName={user?.full_name || '...'}
        profileCompletion={user?.profile_completion ?? 0}
      />

      <main className={styles.main}>
        <div className={styles.pageHeader}>
          <h1 className={styles.title}>My Profile</h1>
          <p className={styles.subtitle}>Manage your personal info, preferences, and skills</p>
        </div>

        {/* ===== Personal Info (editable) ===== */}
        <div className={styles.card}>
          <div className={styles.sectionTitle}><User size={17} /> Personal Information</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, marginBottom: 16 }}>
            <div className={styles.formGroup}>
              <label className={styles.label}><User size={14} /> Full Name</label>
              <input
                style={acctInputStyle}
                value={account.fullName}
                onChange={(e) => {
                  setAccount((a) => ({ ...a, fullName: e.target.value }));
                  setAccountSaved(false);
                  setAccountError('');
                }}
                placeholder="Your name"
              />
            </div>
            <div className={styles.formGroup}>
              <label className={styles.label}><Mail size={14} /> Email</label>
              <input
                type="email"
                style={acctInputStyle}
                value={account.email}
                onChange={(e) => {
                  setAccount((a) => ({ ...a, email: e.target.value }));
                  setAccountSaved(false);
                  setAccountError('');
                }}
                placeholder="you@example.com"
              />
            </div>
          </div>
          {accountError && <p className={styles.readOnlyNote} style={{ color: '#dc2626' }}>{accountError}</p>}
          <button className={styles.saveBtn} onClick={handleSaveAccount} disabled={savingAccount}>
            {savingAccount ? <><Loader2 size={15} className={styles.spin} /> Saving...</> :
             accountSaved ? <><CheckCircle2 size={15} /> Saved!</> :
             <><Save size={15} /> Save Details</>}
          </button>
        </div>

        {/* ===== Job Preferences ===== */}
        <div className={styles.card}>
          <div className={styles.sectionTitle}><Briefcase size={17} /> Job Preferences</div>
          <div className={styles.preferencesLayout}>
            <div className={styles.preferencePanel}>
              <label className={styles.label}>Preferred Work Arrangement</label>
              <div className={styles.pillGroup}>
                {WORK_TYPES.map(type => (
                  <button
                    key={type}
                    className={`${styles.pill} ${prefs.preferred_work_type === type ? styles.pillActive : ''}`}
                    onClick={() => {
                      setPrefs(p => ({ ...p, preferred_work_type: type }));
                      setPrefsSaved(false);
                      setPrefsError('');
                    }}
                  >
                    {prefs.preferred_work_type === type && <CheckCircle2 size={13} />}
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.preferencePanel}>
              <label className={styles.label}>Employment Types</label>
              <div className={styles.pillGroup}>
                {EMPLOYMENT_TYPES.map((type) => {
                  const selected = prefs.employment_types.includes(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      className={`${styles.pill} ${selected ? styles.pillActive : ''}`}
                      onClick={() => toggleEmploymentType(type)}
                    >
                      {selected && <CheckCircle2 size={13} />}
                      {type}
                    </button>
                  );
                })}
              </div>
              <p className={styles.preferenceHint}>No selection means you are open to all employment types.</p>
            </div>

            <div className={`${styles.preferencePanel} ${styles.preferenceDetails}`}>
              <div className={styles.formGroup}>
                <label className={styles.label}><MapPin size={14} /> Preferred Location</label>
                <select
                  className={styles.select}
                  value={prefs.preferred_location}
                  onChange={e => {
                    setPrefs(p => ({ ...p, preferred_location: e.target.value }));
                    setPrefsSaved(false);
                    setPrefsError('');
                  }}
                >
                  <option value="">Select state</option>
                  {LOCATIONS.map(l => <option key={l}>{l}</option>)}
                </select>
              </div>

              <div className={styles.formGroup}>
                <label className={styles.label}>Expected Salary Range (Monthly)</label>
                <div className={styles.salaryRow}>
                  <div className={styles.salaryInput}>
                    <span className={styles.prefix}>RM</span>
                    <input
                      type="number"
                      className={styles.input}
                      placeholder="Min"
                      value={prefs.expected_salary_min}
                      onChange={e => {
                        setPrefs(p => ({ ...p, expected_salary_min: e.target.value }));
                        setPrefsSaved(false);
                        setPrefsError('');
                      }}
                    />
                  </div>
                  <span className={styles.salaryDash}>—</span>
                  <div className={styles.salaryInput}>
                    <span className={styles.prefix}>RM</span>
                    <input
                      type="number"
                      className={styles.input}
                      placeholder="Max"
                      value={prefs.expected_salary_max}
                      onChange={e => {
                        setPrefs(p => ({ ...p, expected_salary_max: e.target.value }));
                        setPrefsSaved(false);
                        setPrefsError('');
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className={styles.preferencesFooter}>
            <span style={{ color: prefsError ? '#dc2626' : undefined }}>
              {prefsError || 'Changes apply to your personalized job recommendations.'}
            </span>
            <button className={styles.saveBtn} onClick={handleSavePrefs} disabled={savingPrefs}>
              {savingPrefs ? <><Loader2 size={15} className={styles.spin} /> Saving...</> :
               prefsSaved ? <><CheckCircle2 size={15} /> Saved!</> :
               <><Save size={15} /> Save Preferences</>}
            </button>
          </div>
        </div>

        {/* ===== My Skills ===== */}
        <div className={styles.card}>
          <div className={styles.skillsHeader}>
            <div className={styles.sectionTitle}><Star size={17} /> My Skills</div>
            <div className={styles.skillsHeaderRight}>
              <span className={styles.selectedCount}>{mySkillIds.size} selected</span>
              <button className={styles.saveBtn} onClick={handleSaveSkills} disabled={savingSkills}>
                {savingSkills ? <><Loader2 size={15} className={styles.spin} /> Saving...</> :
                 skillsSaved ? <><CheckCircle2 size={15} /> Saved!</> :
                 <><Save size={15} /> Save Skills</>}
              </button>
            </div>
          </div>
          <p className={styles.skillsNote}>
            Select all skills you currently have. The system uses these to calculate your job match score.
          </p>
          {skillsError && (
            <p className={styles.readOnlyNote} style={{ color: '#dc2626' }}>{skillsError}</p>
          )}

          <div className={styles.categoriesGrid}>
            {Object.entries(allSkills).map(([category, skills]) => {
              const selectedCount = skills.filter(s => mySkillIds.has(s.skill_id)).length;
              return (
                <div key={category} className={styles.categoryCard}>
                  <div className={styles.categoryHeader}>
                    <span className={styles.categoryName}>{category}</span>
                    <span className={styles.categoryCount}>{selectedCount}/{skills.length}</span>
                  </div>
                  <div className={styles.skillsList}>
                    {skills.map(skill => {
                      const selected = mySkillIds.has(skill.skill_id);
                      return (
                        <button
                          key={skill.skill_id}
                          className={`${styles.skillChip} ${selected ? styles.skillChipSelected : ''}`}
                          onClick={() => toggleSkill(skill.skill_id)}
                        >
                          {selected && <CheckCircle2 size={12} />}
                          {skill.skill_name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>
    </div>
  );
}
