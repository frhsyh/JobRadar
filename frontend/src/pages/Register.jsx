import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  User,
  Mail,
  Lock,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  BriefcaseBusiness,
  Languages,
} from 'lucide-react';
import logo from '../assets/logo.svg';
import StepProgress from '../components/StepProgress';
import { checkEmail, register, saveAuth } from '../api/auth';
import styles from './Register.module.css';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const TOTAL_STEPS = 3;
const EMPLOYMENT_TYPES = ['Full-time', 'Part-time', 'Contract', 'Internship'];

export default function Register() {
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [skills, setSkills] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState(new Set());
  const [selectedSkillIds, setSelectedSkillIds] = useState(new Set());

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    confirmPassword: '',
    workType: 'Remote',
    employmentTypes: [],
    preferredLocation: '',
    salaryMin: '',
    salaryMax: '',
  });

  useEffect(() => {
    let active = true;

    fetch(`${API_BASE}/skills`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(data.message || 'Unable to load the skills catalogue.');
        }
        return data;
      })
      .then((data) => {
        if (active) setSkills(data.skills || []);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setCatalogueLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const update = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
  };

  const careerCategories = useMemo(
    () => [...new Set(
      skills
        .filter((skill) => skill.category !== 'Languages')
        .map((skill) => skill.category)
    )].sort(),
    [skills]
  );

  const languageSkills = useMemo(
    () => skills.filter((skill) => skill.category === 'Languages'),
    [skills]
  );

  const selectedCareerSkills = useMemo(
    () => skills.filter(
      (skill) =>
        skill.category !== 'Languages' && selectedSkillIds.has(skill.skill_id)
    ),
    [skills, selectedSkillIds]
  );

  const selectedLanguageSkills = useMemo(
    () => languageSkills.filter((skill) => selectedSkillIds.has(skill.skill_id)),
    [languageSkills, selectedSkillIds]
  );

  const handleAccountNext = async (event) => {
    event.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const email = form.email.trim().toLowerCase();
      const result = await checkEmail(email);

      if (result.exists) {
        setError('An account with this email already exists. Please sign in instead.');
        return;
      }

      setForm((current) => ({ ...current, email }));
      setStep(2);
    } catch (err) {
      setError(err.message || 'Unable to check the email.');
    } finally {
      setLoading(false);
    }
  };

  const handlePreferencesNext = (event) => {
    event.preventDefault();
    setError('');

    if (form.salaryMin && form.salaryMax && Number(form.salaryMax) < Number(form.salaryMin)) {
      setError('Maximum salary cannot be less than minimum salary.');
      return;
    }

    setStep(3);
  };

  const back = () => {
    setError('');
    setStep((current) => Math.max(current - 1, 1));
  };

  const toggleCategory = (category) => {
    setSelectedCategories((current) => {
      const next = new Set(current);

      if (next.has(category)) {
        next.delete(category);
        const categorySkillIds = new Set(
          skills
            .filter((skill) => skill.category === category)
            .map((skill) => skill.skill_id)
        );

        setSelectedSkillIds((currentSkills) => {
          const nextSkills = new Set(currentSkills);
          categorySkillIds.forEach((id) => nextSkills.delete(id));
          return nextSkills;
        });
      } else {
        next.add(category);
      }

      return next;
    });
  };

  const toggleSkill = (skillId) => {
    setSelectedSkillIds((current) => {
      const next = new Set(current);
      if (next.has(skillId)) next.delete(skillId);
      else next.add(skillId);
      return next;
    });
  };

  const toggleEmploymentType = (employmentType) => {
    setForm((current) => ({
      ...current,
      employmentTypes: current.employmentTypes.includes(employmentType)
        ? current.employmentTypes.filter((type) => type !== employmentType)
        : [...current.employmentTypes, employmentType],
    }));
  };

  const handleComplete = async (event) => {
    event.preventDefault();
    setError('');

    if (selectedCategories.size === 0) {
      setError('Please select at least one career field.');
      return;
    }

    if (selectedCareerSkills.length === 0) {
      setError('Please select at least one skill from your chosen career field.');
      return;
    }

    if (selectedLanguageSkills.length === 0) {
      setError('Please select at least one language proficiency.');
      return;
    }

    setLoading(true);
    try {
      const data = await register({
        ...form,
        skillIds: Array.from(selectedSkillIds),
      });

      saveAuth(data);
      setStep(TOTAL_STEPS + 1);
      setTimeout(() => navigate('/dashboard'), 1200);
    } catch (err) {
      setError(err.message || 'Unable to create the account.');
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

      <div className={`${styles.card} ${step === 3 ? styles.skillsCardWide : ''}`}>
        {step <= TOTAL_STEPS && (
          <div className={styles.headerRow}>
            <h1 className={styles.title}>
              {step === 1 && 'Create account'}
              {step === 2 && 'Job Preferences'}
              {step === 3 && 'Career Fields & Skills'}
            </h1>
            <StepProgress step={step} total={TOTAL_STEPS} />
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleAccountNext} className={styles.form}>
            <p className={styles.subtitle}>
              Let&apos;s start with your basic information. You&apos;ll set your job
              preferences and skills in the next steps.
            </p>

            <label className={styles.label} htmlFor="fullName">Full name</label>
            <div className={styles.inputWrap}>
              <User size={18} className={styles.inputIcon} />
              <input
                id="fullName"
                required
                className={styles.input}
                placeholder="e.g. Ahmad Hassan"
                value={form.fullName}
                onChange={update('fullName')}
              />
            </div>

            <label className={styles.label} htmlFor="email">Email address</label>
            <div className={styles.inputWrap}>
              <Mail size={18} className={styles.inputIcon} />
              <input
                id="email"
                type="email"
                required
                className={styles.input}
                placeholder="you@example.com"
                value={form.email}
                onChange={update('email')}
              />
            </div>

            <div className={styles.row2}>
              <div>
                <label className={styles.label} htmlFor="password">Password</label>
                <div className={styles.inputWrap}>
                  <Lock size={18} className={styles.inputIcon} />
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={8}
                    className={styles.input}
                    placeholder="••••••••"
                    value={form.password}
                    onChange={update('password')}
                  />
                </div>
              </div>
              <div>
                <label className={styles.label} htmlFor="confirmPassword">Confirm password</label>
                <div className={styles.inputWrap}>
                  <Lock size={18} className={styles.inputIcon} />
                  <input
                    id="confirmPassword"
                    type="password"
                    required
                    minLength={8}
                    className={styles.input}
                    placeholder="••••••••"
                    value={form.confirmPassword}
                    onChange={update('confirmPassword')}
                  />
                </div>
              </div>
            </div>

            {error && <p className={styles.errorText}>{error}</p>}

            <button type="submit" className={styles.primaryBtn} disabled={loading}>
              {loading ? (
                <><Loader2 size={18} className={styles.spin} /> Checking email...</>
              ) : (
                <>Continue to Preferences <ArrowRight size={18} /></>
              )}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handlePreferencesNext} className={styles.form}>
            <p className={styles.subtitle}>
              Tell us what kind of job you are looking for so the matching
              engine can rank suitable opportunities.
            </p>

            <label className={styles.label}>Preferred Work Arrangement</label>
            <div className={styles.pillGroup}>
              {['Remote', 'Hybrid', 'On-site'].map((type) => (
                <button
                  key={type}
                  type="button"
                  className={`${styles.pill} ${form.workType === type ? styles.pillActive : ''}`}
                  onClick={() => setForm((current) => ({ ...current, workType: type }))}
                >
                  {form.workType === type && <CheckCircle2 size={15} />}
                  {type}
                </button>
              ))}
            </div>

            <label className={styles.label}>Employment Types You&apos;re Interested In</label>
            <div className={styles.pillGroup}>
              {EMPLOYMENT_TYPES.map((type) => {
                const selected = form.employmentTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    className={`${styles.pill} ${selected ? styles.pillActive : ''}`}
                    onClick={() => toggleEmploymentType(type)}
                  >
                    {selected && <CheckCircle2 size={15} />}
                    {type}
                  </button>
                );
              })}
            </div>
            <p className={styles.preferenceHint}>Leave all unselected if you are open to every employment type.</p>

            <label className={styles.label} htmlFor="preferredLocation">Preferred Location</label>
            <select
              id="preferredLocation"
              required
              className={styles.select}
              value={form.preferredLocation}
              onChange={update('preferredLocation')}
            >
              <option value="">Select state</option>
              <option>Kuala Lumpur</option>
              <option>Selangor</option>
              <option>Penang</option>
              <option>Johor</option>
              <option>Perak</option>
              <option>Sabah</option>
              <option>Sarawak</option>
              <option>Melaka</option>
              <option>Negeri Sembilan</option>
              <option>Pahang</option>
              <option>Kedah</option>
              <option>Kelantan</option>
              <option>Terengganu</option>
              <option>Perlis</option>
              <option>Putrajaya</option>
              <option>Labuan</option>
            </select>

            <label className={styles.label}>Expected Salary Range (Monthly)</label>
            <div className={styles.row2}>
              <div className={styles.inputWrap}>
                <span className={styles.prefix}>RM</span>
                <input
                  type="number"
                  min="0"
                  className={`${styles.input} ${styles.inputWithPrefix}`}
                  placeholder="2,000"
                  value={form.salaryMin}
                  onChange={update('salaryMin')}
                />
              </div>
              <div className={styles.inputWrap}>
                <span className={styles.prefix}>RM</span>
                <input
                  type="number"
                  min="0"
                  className={`${styles.input} ${styles.inputWithPrefix}`}
                  placeholder="3,500"
                  value={form.salaryMax}
                  onChange={update('salaryMax')}
                />
              </div>
            </div>

            {error && <p className={styles.errorText}>{error}</p>}

            <div className={styles.footerRow}>
              <button type="button" onClick={back} className={styles.secondaryBtn}>
                <ArrowLeft size={18} /> Back
              </button>
              <button type="submit" className={styles.primaryBtn}>
                Continue to Skills <ArrowRight size={18} />
              </button>
            </div>
          </form>
        )}

        {step === 3 && (
          <form onSubmit={handleComplete} className={styles.form}>
            <p className={styles.subtitle}>
              Choose one or more career fields, then select the skills and
              languages you already have. These are used to calculate your job match score.
            </p>

            {catalogueLoading ? (
              <div className={styles.catalogueLoading}>
                <Loader2 size={24} className={styles.spin} />
                Loading skills catalogue...
              </div>
            ) : (
              <>
                <div className={styles.skillsSectionHeading}>
                  <BriefcaseBusiness size={17} />
                  <div>
                    <strong>Career Fields</strong>
                    <span>Select more than one when relevant</span>
                  </div>
                </div>

                <div className={styles.categoryPicker}>
                  {careerCategories.map((category) => {
                    const selected = selectedCategories.has(category);
                    return (
                      <button
                        key={category}
                        type="button"
                        className={`${styles.categoryChoice} ${selected ? styles.categoryChoiceSelected : ''}`}
                        onClick={() => toggleCategory(category)}
                      >
                        {selected && <CheckCircle2 size={15} />}
                        {category}
                      </button>
                    );
                  })}
                </div>

                {selectedCategories.size > 0 && (
                  <div className={styles.skillCategoryGrid}>
                    {Array.from(selectedCategories).map((category) => {
                      const categorySkills = skills.filter((skill) => skill.category === category);
                      const selectedCount = categorySkills.filter((skill) => selectedSkillIds.has(skill.skill_id)).length;

                      return (
                        <section key={category} className={styles.skillCategoryCard}>
                          <div className={styles.skillCategoryHeader}>
                            <span>{category}</span>
                            <small>{selectedCount}/{categorySkills.length}</small>
                          </div>
                          <div className={styles.skillChips}>
                            {categorySkills.map((skill) => {
                              const selected = selectedSkillIds.has(skill.skill_id);
                              return (
                                <button
                                  key={skill.skill_id}
                                  type="button"
                                  className={`${styles.skillChip} ${selected ? styles.skillChipSelected : ''}`}
                                  onClick={() => toggleSkill(skill.skill_id)}
                                >
                                  {selected && <CheckCircle2 size={12} />}
                                  {skill.skill_name}
                                </button>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}

                <div className={styles.skillsSectionHeading}>
                  <Languages size={17} />
                  <div>
                    <strong>Languages</strong>
                    <span>Select the languages you are proficient in</span>
                  </div>
                </div>

                <section className={styles.languageCard}>
                  <div className={styles.skillChips}>
                    {languageSkills.map((skill) => {
                      const selected = selectedSkillIds.has(skill.skill_id);
                      return (
                        <button
                          key={skill.skill_id}
                          type="button"
                          className={`${styles.skillChip} ${selected ? styles.skillChipSelected : ''}`}
                          onClick={() => toggleSkill(skill.skill_id)}
                        >
                          {selected && <CheckCircle2 size={12} />}
                          {skill.skill_name}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <div className={styles.selectionSummary}>
                  <span>{selectedCategories.size} career field(s)</span>
                  <span>{selectedCareerSkills.length} career skill(s)</span>
                  <span>{selectedLanguageSkills.length} language(s)</span>
                </div>
              </>
            )}

            {error && <p className={styles.errorText}>{error}</p>}

            <div className={styles.footerRow}>
              <button type="button" onClick={back} className={styles.secondaryBtn} disabled={loading}>
                <ArrowLeft size={18} /> Back
              </button>
              <button
                type="submit"
                className={styles.completeBtn}
                disabled={loading || catalogueLoading}
              >
                {loading ? <Loader2 size={18} className={styles.spin} /> : <CheckCircle2 size={18} />}
                {loading ? 'Creating account...' : 'Create Account & View Matches'}
              </button>
            </div>
          </form>
        )}

        {step === TOTAL_STEPS + 1 && (
          <div className={styles.doneWrap}>
            <CheckCircle2 size={48} className={styles.doneIcon} />
            <h2 className={styles.title}>You&apos;re all set!</h2>
            <p className={styles.subtitle}>
              Your preferences and skills were saved. Redirecting you to your matched jobs...
            </p>
          </div>
        )}

        {step === 1 && (
          <p className={styles.footerText}>
            Already have an account?{' '}
            <Link to="/login" className={styles.footerLink}>Sign in</Link>
          </p>
        )}
      </div>
    </div>
  );
}
