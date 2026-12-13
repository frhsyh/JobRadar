import { useState, useEffect } from 'react';
import { Search, Loader2, SearchX, SlidersHorizontal } from 'lucide-react';
import Sidebar from '../components/Sidebar';
import JobListCard from '../components/JobListCard';
import { getRecommendations, getJobs, getJobSources, getMe, getToken, logout } from '../api/auth';
import { useNavigate } from 'react-router-dom';
import styles from './BrowseJobs.module.css';

const WORK_TYPES = ['All', 'Remote', 'Hybrid', 'On-site'];
const EMPLOYMENT_TYPES = ['Preferred', 'All', 'Full-time', 'Part-time', 'Contract', 'Internship'];
const INDUSTRIES = [
  'IT & Technology', 'Sales & Marketing', 'Administration & Clerical',
  'Customer Service', 'Finance & Accounting',
];
const LOCATIONS = [
  'Kuala Lumpur', 'Selangor', 'Penang', 'Johor', 'Perak', 'Sabah', 'Sarawak',
  'Melaka', 'Negeri Sembilan', 'Pahang', 'Kedah', 'Kelantan', 'Terengganu',
];

export default function BrowseJobs() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [jobs, setJobs] = useState([]);
  const [ranked, setRanked] = useState(true);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const LIMIT = 20;

  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('');
  const [location, setLocation] = useState('');
  const [workType, setWorkType] = useState('All');
  const [employmentType, setEmploymentType] = useState('Preferred');
  const [source, setSource] = useState('');
  const [jobSources, setJobSources] = useState([]);

  useEffect(() => {
    const token = getToken();
    getMe(token)
      .then((data) => setUser(data.user))
      .catch(() => { logout(); navigate('/login'); });
  }, [navigate]);

  useEffect(() => {
    getJobSources()
      .then((data) => setJobSources(data.sources || []))
      .catch(() => setJobSources([]));
  }, []);

  useEffect(() => {
    const token = getToken();
    const params = {
      q: search,
      location,
      category: industry,
      workType: workType === 'All' ? '' : workType,
      employmentType: employmentType === 'Preferred' ? '' : employmentType,
      source,
      limit: 500,
    };

    const timer = setTimeout(() => {
      setLoading(true);
      // Ranked by the RBES engine (each job carries a matchScore)
      getRecommendations(token, params)
        .then((data) => {
          if ((data.jobs || []).length > 0 || !data.error) {
            setJobs(data.jobs || []);
            setRanked(true);
          } else {
            // fallback: profile not set up -> plain unranked list so browse still works
            return getJobs({
              q: search,
              location,
              category: industry,
              workType: workType === 'All' ? '' : workType,
              employmentType: ['Preferred', 'All'].includes(employmentType) ? '' : employmentType,
              source,
              limit: 500,
            })
              .then((d) => { setJobs(d.jobs || []); setRanked(false); });
          }
        })
        .catch(() => { setJobs([]); setRanked(false); })
        .finally(() => setLoading(false));
    }, 300);

    return () => clearTimeout(timer);
  }, [search, industry, location, workType, employmentType, source]);

  const total = jobs.length;
  const totalPages = Math.ceil(total / LIMIT);
  const pageJobs = jobs.slice((page - 1) * LIMIT, page * LIMIT);

  const clearFilters = () => {
    setSearch('');
    setIndustry('');
    setLocation('');
    setWorkType('All');
    setEmploymentType('Preferred');
    setSource('');
    setPage(1);
  };
  const hasFilters = search || industry || location || workType !== 'All' || employmentType !== 'Preferred' || source;

  return (
    <div className={styles.page}>
      <Sidebar userName={user?.full_name || '...'} profileCompletion={user?.profile_completion ?? 0} />

      <main className={styles.main}>
        <section className={styles.header}>
          <h1 className={styles.title}>Browse Jobs</h1>
          <p className={styles.subtitle}>
            Explore jobs aggregated from across the web
            {ranked ? ', ranked by how well they match you.' : '.'}
          </p>
        </section>

        <section className={styles.filters}>
          {/* Search */}
          <div className={styles.searchWrap}>
            <Search size={18} className={styles.searchIcon} />
            <input
              className={styles.searchInput}
              placeholder="Search job title or company..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            />
          </div>

          {/* Dropdown filters */}
          <div className={styles.filterGrid}>
            <div className={styles.filterField}>
              <label className={styles.filterLabel}>Industry</label>
              <select className={styles.filterSelect} value={industry} onChange={(e) => { setIndustry(e.target.value); setPage(1); }}>
                <option value="">All industries</option>
                {INDUSTRIES.map((i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>

            <div className={styles.filterField}>
              <label className={styles.filterLabel}>Location</label>
              <select className={styles.filterSelect} value={location} onChange={(e) => { setLocation(e.target.value); setPage(1); }}>
                <option value="">All locations</option>
                {LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>

            <div className={styles.filterField}>
              <label className={styles.filterLabel}>Work Arrangement</label>
              <select className={styles.filterSelect} value={workType} onChange={(e) => { setWorkType(e.target.value); setPage(1); }}>
                {WORK_TYPES.map((w) => <option key={w} value={w}>{w === 'All' ? 'All arrangements' : w}</option>)}
              </select>
            </div>

            <div className={styles.filterField}>
              <label className={styles.filterLabel}>Employment Type</label>
              <select className={styles.filterSelect} value={employmentType} onChange={(e) => { setEmploymentType(e.target.value); setPage(1); }}>
                {EMPLOYMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type === 'Preferred' ? 'My preferred types' : type === 'All' ? 'All employment types' : type}
                  </option>
                ))}
              </select>
            </div>

            <div className={styles.filterField}>
              <label className={styles.filterLabel}>Job Source</label>
              <select className={styles.filterSelect} value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }}>
                <option value="">All sources</option>
                {jobSources.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
          </div>

          {hasFilters && (
            <button onClick={clearFilters} className={styles.clearBtn}>
              <SlidersHorizontal size={14} /> Clear filters
            </button>
          )}
        </section>

        <section className={styles.resultsSection}>
          <div className={styles.resultsHeader}>
            {loading
              ? 'Searching...'
              : `${total} job${total === 1 ? '' : 's'} found${ranked ? ' • ranked by match' : ''}`}
          </div>

          {loading && (
            <div className={styles.emptyState}>
              <Loader2 size={28} className={styles.spin} />
              <p>Loading jobs...</p>
            </div>
          )}

          {!loading && pageJobs.length === 0 && (
            <div className={styles.emptyState}>
              <SearchX size={28} />
              <p>No jobs match your filters. Try adjusting your search.</p>
            </div>
          )}

          {!loading && pageJobs.length > 0 && (
            <div className={styles.jobsList}>
              {pageJobs.map((job) => (
                <JobListCard key={job.job_id} job={job} matchScore={ranked ? job.matchScore : null} />
              ))}
            </div>
          )}

          {!loading && totalPages > 1 && (
            <div className={styles.pagination}>
              <button className={styles.pageBtn} disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
                ← Previous
              </button>
              <span className={styles.pageInfo}>Page {page} of {totalPages}</span>
              <button className={styles.pageBtn} disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
                Next →
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
