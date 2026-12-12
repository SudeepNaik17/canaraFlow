-- Supabase PostgreSQL Schema & Optimized Indexes

CREATE TABLE courses (
	id SERIAL NOT NULL, 
	code VARCHAR(32) NOT NULL, 
	name VARCHAR(255) NOT NULL, 
	department_code VARCHAR(16) NOT NULL, 
	semester INTEGER NOT NULL, 
	credits INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_course_dept_sem UNIQUE (code, department_code, semester), 
	CONSTRAINT ck_course_dept CHECK (department_code IN ('CSE', 'AIML', 'IS', 'EC')), 
	CONSTRAINT ck_course_sem CHECK (semester >= 1 AND semester <= 8)
);

CREATE INDEX ix_courses_code ON courses (code);

CREATE INDEX ix_courses_department_code ON courses (department_code);

CREATE INDEX ix_courses_id ON courses (id);

CREATE INDEX ix_courses_semester ON courses (semester);

CREATE TABLE departments (
	id SERIAL NOT NULL, 
	code VARCHAR(16) NOT NULL, 
	name VARCHAR(255) NOT NULL, 
	attendance_threshold FLOAT NOT NULL, 
	good_standing_pct FLOAT NOT NULL, 
	at_risk_pct FLOAT NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE UNIQUE INDEX ix_departments_code ON departments (code);

CREATE INDEX ix_departments_id ON departments (id);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	email VARCHAR(255) NOT NULL, 
	username VARCHAR(128) NOT NULL, 
	password_hash VARCHAR(255) NOT NULL, 
	full_name VARCHAR(255) NOT NULL, 
	role VARCHAR(32) NOT NULL, 
	department_code VARCHAR(16) NOT NULL, 
	usn VARCHAR(64), 
	faculty_id VARCHAR(64), 
	designation VARCHAR(128), 
	semester INTEGER, 
	must_change_password BOOLEAN NOT NULL, 
	is_active BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_users_role CHECK (role IN ('student', 'faculty', 'hod', 'admin')), 
	CONSTRAINT ck_users_dept CHECK (department_code IN ('CSE', 'AIML', 'IS', 'EC', 'ADMIN'))
);

CREATE INDEX ix_users_active_role_dept ON users (role, department_code) WHERE is_active = true;

CREATE INDEX ix_users_department_code ON users (department_code);

CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE INDEX ix_users_id ON users (id);

CREATE INDEX ix_users_role ON users (role);

CREATE UNIQUE INDEX ix_users_username ON users (username);

CREATE TABLE audit_logs (
	id SERIAL NOT NULL, 
	actor_user_id INTEGER, 
	actor_role VARCHAR(32) NOT NULL, 
	action VARCHAR(128) NOT NULL, 
	entity_type VARCHAR(64) NOT NULL, 
	entity_id VARCHAR(64), 
	details_json TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(actor_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_audit_created_at ON audit_logs (created_at);

CREATE INDEX ix_audit_logs_action ON audit_logs (action);

CREATE INDEX ix_audit_logs_actor_user_id ON audit_logs (actor_user_id);

CREATE INDEX ix_audit_logs_id ON audit_logs (id);

CREATE TABLE bulk_upload_history (
	id SERIAL NOT NULL, 
	upload_type VARCHAR(32) NOT NULL, 
	uploaded_by_user_id INTEGER, 
	department_code VARCHAR(16), 
	academic_year VARCHAR(32), 
	semester INTEGER, 
	course_code VARCHAR(32), 
	assessment_type VARCHAR(64), 
	filename VARCHAR(255) NOT NULL, 
	total_rows INTEGER NOT NULL, 
	success_count INTEGER NOT NULL, 
	failed_count INTEGER NOT NULL, 
	summary_json TEXT, 
	is_published BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(uploaded_by_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_bulk_upload_history_department_code ON bulk_upload_history (department_code);

CREATE INDEX ix_bulk_upload_history_id ON bulk_upload_history (id);

CREATE INDEX ix_bulk_upload_history_upload_type ON bulk_upload_history (upload_type);

CREATE TABLE grievance_requests (
	id SERIAL NOT NULL, 
	request_code VARCHAR(32) NOT NULL, 
	requester_user_id INTEGER NOT NULL, 
	requester_role VARCHAR(32) NOT NULL, 
	requester_name VARCHAR(255) NOT NULL, 
	requester_identifier VARCHAR(64) NOT NULL, 
	department_code VARCHAR(16) NOT NULL, 
	semester_or_designation VARCHAR(128), 
	category VARCHAR(64) NOT NULL, 
	sub_type VARCHAR(128) NOT NULL, 
	request_kind VARCHAR(32), 
	from_date DATE, 
	to_date DATE, 
	title VARCHAR(255) NOT NULL, 
	description TEXT NOT NULL, 
	assigned_authority VARCHAR(32) NOT NULL, 
	assigned_department VARCHAR(16) NOT NULL, 
	assigned_to_user_id INTEGER, 
	status VARCHAR(32) NOT NULL, 
	remarks TEXT, 
	ai_summary TEXT, 
	supporting_doc_name VARCHAR(255), 
	supporting_doc_path VARCHAR(512), 
	response_doc_name VARCHAR(255), 
	response_doc_path VARCHAR(512), 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_req_dept CHECK (department_code IN ('CSE', 'AIML', 'IS', 'EC')), 
	CONSTRAINT ck_req_category CHECK (category IN ('leave_permission', 'fee_issue', 'document_request', 'salary_issue')), 
	CONSTRAINT ck_req_authority CHECK (assigned_authority IN ('HOD', 'Administration')), 
	CONSTRAINT ck_req_status CHECK (status IN ('Submitted', 'Pending', 'In Progress', 'Approved', 'Rejected', 'Completed')), 
	FOREIGN KEY(requester_user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(assigned_to_user_id) REFERENCES users (id)
);

CREATE INDEX ix_grievance_requests_assigned_authority ON grievance_requests (assigned_authority);

CREATE INDEX ix_grievance_requests_assigned_department ON grievance_requests (assigned_department);

CREATE INDEX ix_grievance_requests_assigned_to_user_id ON grievance_requests (assigned_to_user_id);

CREATE INDEX ix_grievance_requests_category ON grievance_requests (category);

CREATE INDEX ix_grievance_requests_department_code ON grievance_requests (department_code);

CREATE INDEX ix_grievance_requests_id ON grievance_requests (id);

CREATE UNIQUE INDEX ix_grievance_requests_request_code ON grievance_requests (request_code);

CREATE INDEX ix_grievance_requests_requester_role ON grievance_requests (requester_role);

CREATE INDEX ix_grievance_requests_requester_user_id ON grievance_requests (requester_user_id);

CREATE INDEX ix_grievance_requests_status ON grievance_requests (status);

CREATE INDEX ix_req_active_queue ON grievance_requests (assigned_authority, assigned_department, created_at) WHERE status IN ('Submitted', 'Pending', 'In Progress');

CREATE INDEX ix_req_auth_dept ON grievance_requests (assigned_authority, assigned_department);

CREATE INDEX ix_req_auth_dept_status_created ON grievance_requests (assigned_authority, assigned_department, status, created_at);

CREATE INDEX ix_req_requester_created ON grievance_requests (requester_user_id, created_at);

CREATE TABLE institutional_documents (
	id SERIAL NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	doc_code VARCHAR(64) NOT NULL, 
	category VARCHAR(128) NOT NULL, 
	filename VARCHAR(255) NOT NULL, 
	file_path VARCHAR(512) NOT NULL, 
	file_type VARCHAR(32) NOT NULL, 
	content_text TEXT NOT NULL, 
	chunks_json TEXT NOT NULL, 
	uploaded_by_user_id INTEGER, 
	indexed_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(uploaded_by_user_id) REFERENCES users (id)
);

CREATE UNIQUE INDEX ix_institutional_documents_doc_code ON institutional_documents (doc_code);

CREATE INDEX ix_institutional_documents_id ON institutional_documents (id);

CREATE TABLE student_attendance (
	id SERIAL NOT NULL, 
	student_user_id INTEGER NOT NULL, 
	course_code VARCHAR(32) NOT NULL, 
	course_name VARCHAR(255) NOT NULL, 
	semester INTEGER NOT NULL, 
	total_classes INTEGER NOT NULL, 
	attended_classes INTEGER NOT NULL, 
	percentage FLOAT NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_stu_att_course_sem UNIQUE (student_user_id, course_code, semester), 
	CONSTRAINT ck_stu_att_counts CHECK (total_classes >= 0 AND attended_classes >= 0 AND attended_classes <= total_classes), 
	FOREIGN KEY(student_user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_student_attendance_id ON student_attendance (id);

CREATE INDEX ix_student_attendance_student_user_id ON student_attendance (student_user_id);

CREATE TABLE agent_logs (
	id SERIAL NOT NULL, 
	trace_id VARCHAR(64) NOT NULL, 
	request_id INTEGER, 
	user_id INTEGER, 
	agent_name VARCHAR(64) NOT NULL, 
	action VARCHAR(128) NOT NULL, 
	input_summary TEXT, 
	output_summary TEXT, 
	status VARCHAR(32) NOT NULL, 
	execution_mode VARCHAR(32) NOT NULL, 
	duration_ms INTEGER NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(request_id) REFERENCES grievance_requests (id) ON DELETE SET NULL, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_agent_logs_agent_name ON agent_logs (agent_name);

CREATE INDEX ix_agent_logs_created_at ON agent_logs (created_at);

CREATE INDEX ix_agent_logs_id ON agent_logs (id);

CREATE INDEX ix_agent_logs_request_id ON agent_logs (request_id);

CREATE INDEX ix_agent_logs_trace_id ON agent_logs (trace_id);

CREATE INDEX ix_agent_logs_user_created ON agent_logs (user_id, created_at);

CREATE TABLE notifications (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	title VARCHAR(255) NOT NULL, 
	message TEXT NOT NULL, 
	notification_type VARCHAR(64) NOT NULL, 
	related_request_id INTEGER, 
	is_read BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(related_request_id) REFERENCES grievance_requests (id) ON DELETE SET NULL
);

CREATE INDEX ix_notif_unread_user ON notifications (user_id, created_at) WHERE is_read = false;

CREATE INDEX ix_notif_user_created ON notifications (user_id, created_at);

CREATE INDEX ix_notifications_id ON notifications (id);

CREATE INDEX ix_notifications_user_id ON notifications (user_id);

CREATE TABLE request_history (
	id SERIAL NOT NULL, 
	request_id INTEGER NOT NULL, 
	actor_user_id INTEGER, 
	actor_name VARCHAR(255) NOT NULL, 
	actor_role VARCHAR(32) NOT NULL, 
	status VARCHAR(32) NOT NULL, 
	remarks TEXT, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(request_id) REFERENCES grievance_requests (id) ON DELETE CASCADE, 
	FOREIGN KEY(actor_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_req_history_actor ON request_history (actor_user_id);

CREATE INDEX ix_req_history_req_created ON request_history (request_id, created_at);

CREATE INDEX ix_request_history_id ON request_history (id);

CREATE INDEX ix_request_history_request_id ON request_history (request_id);

CREATE TABLE student_marks (
	id SERIAL NOT NULL, 
	student_user_id INTEGER NOT NULL, 
	usn VARCHAR(64) NOT NULL, 
	department_code VARCHAR(16) NOT NULL, 
	academic_year VARCHAR(32) NOT NULL, 
	semester INTEGER NOT NULL, 
	course_id INTEGER NOT NULL, 
	course_code VARCHAR(32) NOT NULL, 
	course_name VARCHAR(255) NOT NULL, 
	assessment_type VARCHAR(64) NOT NULL, 
	marks_obtained FLOAT NOT NULL, 
	maximum_marks FLOAT NOT NULL, 
	percentage FLOAT NOT NULL, 
	is_published BOOLEAN NOT NULL, 
	uploaded_by_user_id INTEGER, 
	upload_batch_id INTEGER, 
	created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_student_mark_entry UNIQUE (student_user_id, academic_year, semester, course_id, assessment_type), 
	CONSTRAINT ck_mark_bounds CHECK (marks_obtained >= 0 AND maximum_marks > 0 AND marks_obtained <= maximum_marks), 
	FOREIGN KEY(student_user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(course_id) REFERENCES courses (id) ON DELETE CASCADE, 
	FOREIGN KEY(uploaded_by_user_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(upload_batch_id) REFERENCES bulk_upload_history (id) ON DELETE SET NULL
);

CREATE INDEX ix_marks_published_student ON student_marks (student_user_id, semester) WHERE is_published = true;

CREATE INDEX ix_marks_student_pub_sem ON student_marks (student_user_id, is_published, semester);

CREATE INDEX ix_marks_upload_batch ON student_marks (upload_batch_id);

CREATE INDEX ix_marks_uploaded_by ON student_marks (uploaded_by_user_id);

CREATE INDEX ix_student_marks_course_id ON student_marks (course_id);

CREATE INDEX ix_student_marks_department_code ON student_marks (department_code);

CREATE INDEX ix_student_marks_id ON student_marks (id);

CREATE INDEX ix_student_marks_is_published ON student_marks (is_published);

CREATE INDEX ix_student_marks_semester ON student_marks (semester);

CREATE INDEX ix_student_marks_student_user_id ON student_marks (student_user_id);

CREATE INDEX ix_student_marks_usn ON student_marks (usn);
