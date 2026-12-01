export type TaskPriority = "High" | "Medium" | "Low";
export type TaskStatus = "To Do" | "In Progress" | "Done";
export type DayStatus = "Full day" | "Half day" | "Leave";
export type StatusReason =
  | "Late arrival"
  | "Left early"
  | "Casual"
  | "Sick"
  | "Comp Off";
export type UserRole = "admin" | "employee";
export type LeaveKind = "Casual" | "Sick" | "Comp Off";
export type LeaveStatus = "Pending" | "Approved" | "Rejected";


export type Profile = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: UserRole;
  clock_in_by: string;
  clock_out_after: string;
  wednesday_clock_in_by: string | null;
  /** Clock-in overrides keyed by day of week ("0" = Sunday … "6" = Saturday). */
  weekday_clock_in_by: Record<string, string> | null;
  remote_ok: boolean;
  casual_total: number;
  sick_total: number;
  comp_off_total: number;
  created_at: string;
};

export type Attendance = {
  id: string;
  user_id: string;
  work_date: string;
  clock_in: string | null;
  clock_out: string | null;
  status: DayStatus | null;
  status_reason: StatusReason | null;
  status_overridden: boolean;
  auto_clocked_out?: boolean;
  /** True = not charged against leave (e.g. a half day waived from CL). */
  exclude_from_leave?: boolean;
  created_at: string;
  clock_in_lat: number | null;
  clock_in_lng: number | null;
  clock_in_accuracy: number | null;
  clock_in_ip: string | null;
  clock_out_lat: number | null;
  clock_out_lng: number | null;
  clock_out_accuracy: number | null;
  clock_out_ip: string | null;
};

export type OfficeSettingsRow = {
  id: number;
  label: string;
  address: string;
  lat: number;
  lng: number;
  radius_m: number;
  allowed_ips: string[];
  static_ip: string | null;
  updated_at: string;
};

export type DelayNotice = {
  id: string;
  user_id: string;
  work_date: string;
  eta: string;
  reason: string;
  message: string;
  created_at: string;
};

export type Task = {
  id: string;
  user_id: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_date: string | null;
  created_at: string;
};

export type LeaveRequest = {
  id: string;
  user_id: string;
  kind: LeaveKind;
  from_date: string;
  to_date: string;
  reason: string;
  status: LeaveStatus;
  created_at: string;
};

export type Holiday = {
  work_date: string;
  name: string;
};

export type DailyReportSend = {
  work_date: string;
  sent_at: string;
};

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile;
        Insert: {
          id: string;
          full_name?: string | null;
          email?: string | null;
          role?: UserRole;
          clock_in_by?: string;
          clock_out_after?: string;
          wednesday_clock_in_by?: string | null;
          weekday_clock_in_by?: Record<string, string> | null;
          remote_ok?: boolean;
          casual_total?: number;
          sick_total?: number;
          comp_off_total?: number;
          created_at?: string;
        };
        Update: {
          full_name?: string | null;
          email?: string | null;
          role?: UserRole;
          clock_in_by?: string;
          clock_out_after?: string;
          wednesday_clock_in_by?: string | null;
          weekday_clock_in_by?: Record<string, string> | null;
          remote_ok?: boolean;
          casual_total?: number;
          sick_total?: number;
          comp_off_total?: number;
        };
        Relationships: [];
      };
      attendance: {
        Row: Attendance;
        Insert: {
          id?: string;
          user_id: string;
          work_date: string;
          clock_in?: string | null;
          clock_out?: string | null;
          status?: DayStatus | null;
          status_reason?: StatusReason | null;
          created_at?: string;
          clock_in_lat?: number | null;
          clock_in_lng?: number | null;
          clock_in_accuracy?: number | null;
          clock_in_ip?: string | null;
        };
        Update: {
          clock_in?: string | null;
          clock_out?: string | null;
          status?: DayStatus | null;
          status_reason?: StatusReason | null;
          status_overridden?: boolean;
          clock_in_lat?: number | null;
          clock_in_lng?: number | null;
          clock_in_accuracy?: number | null;
          clock_in_ip?: string | null;
          clock_out_lat?: number | null;
          clock_out_lng?: number | null;
          clock_out_accuracy?: number | null;
          clock_out_ip?: string | null;
          auto_clocked_out?: boolean;
        };
        Relationships: [];
      };
      office_settings: {
        Row: OfficeSettingsRow;
        Insert: OfficeSettingsRow;
        Update: {
          label?: string;
          address?: string;
          lat?: number;
          lng?: number;
          radius_m?: number;
          allowed_ips?: string[];
          static_ip?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      tasks: {
        Row: Task;
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          priority?: TaskPriority;
          status?: TaskStatus;
          due_date?: string | null;
          created_at?: string;
        };
        Update: {
          title?: string;
          priority?: TaskPriority;
          status?: TaskStatus;
          due_date?: string | null;
        };
        Relationships: [];
      };
      delay_notices: {
        Row: DelayNotice;
        Insert: {
          id?: string;
          user_id: string;
          work_date: string;
          eta: string;
          reason: string;
          message: string;
          created_at?: string;
        };
        Update: {
          eta?: string;
          reason?: string;
          message?: string;
        };
        Relationships: [];
      };
      leave_requests: {
        Row: LeaveRequest;
        Insert: {
          id?: string;
          user_id: string;
          kind: LeaveKind;
          from_date: string;
          to_date: string;
          reason: string;
          status?: LeaveStatus;
          created_at?: string;
        };
        Update: {
          status?: LeaveStatus;
        };
        Relationships: [];
      };
      holidays: {
        Row: Holiday;
        Insert: {
          work_date: string;
          name?: string;
        };
        Update: {
          name?: string;
        };
        Relationships: [];
      };
      daily_report_sends: {
        Row: DailyReportSend;
        Insert: {
          work_date: string;
          sent_at?: string;
        };
        Update: {
          sent_at?: string;
        };
        Relationships: [];
      }; 
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      clock_in: {
        Args: Record<PropertyKey, never>;
        Returns: Attendance;
      };
      clock_out: {
        Args: Record<PropertyKey, never>;
        Returns: Attendance;
      };
      close_open_attendance: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
    };
    Enums: {
      task_priority: TaskPriority;
      task_status: TaskStatus;
      user_role: UserRole;
      leave_kind: LeaveKind;
      leave_status: LeaveStatus;
    };  
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};


