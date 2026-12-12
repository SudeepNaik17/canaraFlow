export type UserRole = 'student' | 'faculty' | 'hod' | 'admin'
export type DepartmentCode = 'CSE' | 'AIML' | 'IS' | 'EC'
export type RequestStatus = 'Submitted' | 'Pending' | 'In Progress' | 'Approved' | 'Rejected' | 'Completed'
export type RequestCategory = 'leave_permission' | 'fee_issue' | 'document_request' | 'salary_issue'

export interface UserProfile {
  id: number
  email: string
  username: string
  full_name: string
  role: UserRole
  department_code: string
  usn?: string | null
  faculty_id?: string | null
  designation?: string | null
  semester?: number | null
  must_change_password?: boolean
  is_active: boolean
}

export interface RequestHistoryItem {
  id: number
  actor_name: string
  actor_role: string
  status: string
  remarks?: string | null
  created_at: string
}

export interface GrievanceRequestItem {
  id: number
  request_code: string
  requester_user_id: number
  requester_role: string
  requester_name: string
  requester_identifier: string
  department_code: DepartmentCode
  semester_or_designation?: string | null
  category: RequestCategory
  sub_type: string
  request_kind?: string | null
  from_date?: string | null
  to_date?: string | null
  title: string
  description: string
  assigned_authority: 'HOD' | 'Administration'
  assigned_department: string
  assigned_to_user_id?: number | null
  assigned_to_name?: string | null
  status: RequestStatus
  remarks?: string | null
  ai_summary?: string | null
  supporting_doc_name?: string | null
  response_doc_name?: string | null
  created_at: string
  updated_at: string
  history: RequestHistoryItem[]
}

export interface NotificationItem {
  id: number
  user_id: number
  title: string
  message: string
  notification_type: string
  related_request_id?: number | null
  is_read: boolean
  created_at: string
}

export interface AuditLogEntry {
  id: number
  actor_user_id?: number | null
  actor_role: string
  action: string
  entity_type: string
  entity_id?: string | null
  details_json?: string | null
  created_at: string
}

export interface AgentStepTrace {
  agent_name: string
  action: string
  status: string
  summary: string
  execution_mode: string
  duration_ms: number
}

export interface RagSource {
  doc_code: string
  title: string
  section: string
  score: number
  excerpt: string
}

export interface AssistantChatResponse {
  trace_id: string
  intent: string
  reply: string
  needs_follow_up: boolean
  missing_fields: string[]
  request_created: boolean
  request_id?: number | null
  request_code?: string | null
  assigned_authority?: string | null
  assigned_department?: string | null
  workflow_status?: string | null
  sources: RagSource[]
  agent_trace: AgentStepTrace[]
  execution_mode: string
}

export interface AgentLogEntry {
  id: number
  trace_id: string
  request_id?: number | null
  user_id?: number | null
  agent_name: string
  action: string
  input_summary?: string | null
  output_summary?: string | null
  status: string
  execution_mode: string
  duration_ms: number
  created_at: string
}

export interface CourseOption {
  id: number
  code: string
  name: string
  department_code: string
  semester: number
  credits: number
}

export interface StudentMarkRecord {
  id: number
  academic_year: string
  semester: number
  course_code: string
  course_name: string
  assessment_type: string
  marks_obtained: number
  maximum_marks: number
  percentage: number
  is_published: boolean
  updated_at: string
}

export interface StudentAttendanceRecord {
  id: number
  course_code: string
  course_name: string
  semester: number
  total_classes: number
  attended_classes: number
  percentage: number
}

export interface StudentAcademicProfile {
  student_id: number
  student_name: string
  usn: string
  email: string
  department_code: string
  current_semester: number
  attendance_percentage: number | null
  overall_performance: number | null
  academic_status: string
  thresholds: {
    attendance_threshold: number
    good_standing_pct: number
    at_risk_pct: number
  }
  total_subjects: number
  marks: StudentMarkRecord[]
  attendance: StudentAttendanceRecord[]
  semester_summary: {
    semester: number
    subjects_count: number
    assessments_count: number
    average_percentage: number
  }[]
}

export interface DepartmentAnalytics {
  trace_id: string
  department_code: string
  total_students: number
  department_average_percentage: number | null
  status_counts: Record<string, number>
  students_requiring_attention: {
    student_id: number
    student_name: string
    usn: string
    academic_status: string
    attendance_percentage: number | null
    overall_performance: number | null
  }[]
  summary: string
}
