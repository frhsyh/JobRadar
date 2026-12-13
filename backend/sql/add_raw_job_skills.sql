CREATE TABLE IF NOT EXISTS raw_job_skills (
  raw_skill_id INT AUTO_INCREMENT PRIMARY KEY,
  job_id       INT NOT NULL,
  skill_name   VARCHAR(120) NOT NULL,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_job_raw_skill (job_id, skill_name),
  FOREIGN KEY (job_id) REFERENCES job_listings(job_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS raw_job_skill_mappings (
  raw_skill_id INT NOT NULL,
  skill_id     INT NOT NULL,
  PRIMARY KEY (raw_skill_id, skill_id),
  FOREIGN KEY (raw_skill_id) REFERENCES raw_job_skills(raw_skill_id) ON DELETE CASCADE,
  FOREIGN KEY (skill_id)     REFERENCES skills(skill_id)             ON DELETE CASCADE
);
