CREATE TABLE IF NOT EXISTS user_employment_preferences (
  profile_id     INT NOT NULL,
  employment_type ENUM('Full-time', 'Part-time', 'Contract', 'Internship') NOT NULL,
  PRIMARY KEY (profile_id, employment_type),
  FOREIGN KEY (profile_id) REFERENCES user_profiles(profile_id) ON DELETE CASCADE
);
