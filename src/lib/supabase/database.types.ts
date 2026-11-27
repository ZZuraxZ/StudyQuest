export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      personal_question_sets: {
        Row: { course_id: string; topic: number; source_sha256: string; generation: number; questions: Json | null; lease_until: string; lease_generation: number };
        Insert: never;
        Update: { generation?: number; questions?: Json; lease_until?: string };
        Relationships: [];
      };
      personal_topic_progress: {
        Row: { course_id: string; topic: number; best_correct: number; xp_awarded: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      personal_courses: {
        Row: { id: string; owner_id: string; title: string; tag: string; slot: number; created_at: string };
        Insert: { title: string; tag?: string; slot?: number };
        Update: Record<string, never>;
        Relationships: [];
      };
      personal_pdf_reviews: {
        Row: {
          course_id: string; source_sha256: string; status: "failed" | "needs_review" | "confirmed";
          page_count: number | null; flagged_pages: number[]; draft_topics: Json | null; confirmed_topics: Json | null;
        };
        Insert: {
          course_id: string; source_sha256: string; status: "failed" | "needs_review";
          page_count?: number; flagged_pages?: number[]; draft_topics?: Json;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
      attempt_answers: {
        Row: {
          answer: Json;
          answer_text: string;
          attempt_id: string;
          feedback: Json;
          question_id: string;
        };
        Insert: {
          answer: Json;
          answer_text: string;
          attempt_id: string;
          feedback: Json;
          question_id: string;
        };
        Update: {
          answer?: Json;
          answer_text?: string;
          attempt_id?: string;
          feedback?: Json;
          question_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "attempt_answers_attempt_id_fkey";
            columns: ["attempt_id"];
            isOneToOne: false;
            referencedRelation: "lesson_attempts";
            referencedColumns: ["id"];
          },
        ];
      };
      courses: {
        Row: {
          created_at: string;
          description: string;
          id: string;
          position: number;
          status: string;
          symbol: string;
          title: string;
        };
        Insert: {
          created_at?: string;
          description?: string;
          id: string;
          position?: number;
          status?: string;
          symbol?: string;
          title: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          id?: string;
          position?: number;
          status?: string;
          symbol?: string;
          title?: string;
        };
        Relationships: [];
      };
      documents: {
        Row: {
          course_id: string;
          created_at: string;
          id: string;
          storage_path: string;
          title: string;
        };
        Insert: {
          course_id: string;
          created_at?: string;
          id?: string;
          storage_path: string;
          title: string;
        };
        Update: {
          course_id?: string;
          created_at?: string;
          id?: string;
          storage_path?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "documents_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      lesson_attempts: {
        Row: {
          completed_at: string | null;
          course_id: string;
          created_at: string;
          current_index: number;
          id: string;
          lesson_version_id: string;
          mode: string;
          parent_attempt_id: string | null;
          question_ids: string[];
          status: string;
          topic_id: string;
          user_id: string;
          xp_awarded: number;
        };
        Insert: {
          completed_at?: string | null;
          course_id: string;
          created_at?: string;
          current_index?: number;
          id?: string;
          lesson_version_id: string;
          mode: string;
          parent_attempt_id?: string | null;
          question_ids: string[];
          status?: string;
          topic_id: string;
          user_id: string;
          xp_awarded?: number;
        };
        Update: {
          completed_at?: string | null;
          course_id?: string;
          created_at?: string;
          current_index?: number;
          id?: string;
          lesson_version_id?: string;
          mode?: string;
          parent_attempt_id?: string | null;
          question_ids?: string[];
          status?: string;
          topic_id?: string;
          user_id?: string;
          xp_awarded?: number;
        };
        Relationships: [
          {
            foreignKeyName: "lesson_attempts_lesson_version_id_course_id_topic_id_fkey";
            columns: ["lesson_version_id", "course_id", "topic_id"];
            isOneToOne: false;
            referencedRelation: "lesson_versions";
            referencedColumns: ["id", "course_id", "topic_id"];
          },
          {
            foreignKeyName: "lesson_attempts_parent_attempt_id_fkey";
            columns: ["parent_attempt_id"];
            isOneToOne: false;
            referencedRelation: "lesson_attempts";
            referencedColumns: ["id"];
          },
        ];
      };
      lesson_versions: {
        Row: {
          course_id: string;
          id: string;
          is_active: boolean;
          status: string;
          title: string;
          topic_id: string;
          version: number;
        };
        Insert: {
          course_id: string;
          id?: string;
          is_active?: boolean;
          status?: string;
          title: string;
          topic_id: string;
          version: number;
        };
        Update: {
          course_id?: string;
          id?: string;
          is_active?: boolean;
          status?: string;
          title?: string;
          topic_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "lesson_versions_course_id_topic_id_fkey";
            columns: ["course_id", "topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["course_id", "id"];
          },
        ];
      };
      topic_progress: {
        Row: {
          best_percent: number;
          completed_at: string;
          course_id: string;
          first_attempt_id: string;
          topic_id: string;
          user_id: string;
          xp_awarded: number;
        };
        Insert: {
          best_percent: number;
          completed_at: string;
          course_id: string;
          first_attempt_id: string;
          topic_id: string;
          user_id: string;
          xp_awarded: number;
        };
        Update: {
          best_percent?: number;
          completed_at?: string;
          course_id?: string;
          first_attempt_id?: string;
          topic_id?: string;
          user_id?: string;
          xp_awarded?: number;
        };
        Relationships: [
          {
            foreignKeyName: "topic_progress_course_id_topic_id_fkey";
            columns: ["course_id", "topic_id"];
            isOneToOne: false;
            referencedRelation: "topics";
            referencedColumns: ["course_id", "id"];
          },
          {
            foreignKeyName: "topic_progress_first_attempt_id_fkey";
            columns: ["first_attempt_id"];
            isOneToOne: false;
            referencedRelation: "lesson_attempts";
            referencedColumns: ["id"];
          },
        ];
      };
      topics: {
        Row: {
          course_id: string;
          description: string;
          id: string;
          minutes: number;
          page_end: number;
          page_start: number;
          position: number;
          title: string;
        };
        Insert: {
          course_id: string;
          description?: string;
          id: string;
          minutes: number;
          page_end: number;
          page_start: number;
          position: number;
          title: string;
        };
        Update: {
          course_id?: string;
          description?: string;
          id?: string;
          minutes?: number;
          page_end?: number;
          page_start?: number;
          position?: number;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "topics_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      claim_personal_question_generation: {
        Args: { p_course: string; p_topic: number; p_sha: string; p_generation: number };
        Returns: boolean;
      };
      reserve_personal_provider_call: { Args: { p_limit: number }; Returns: boolean };
      save_personal_pdf_draft: {
        Args: { p_course_id: string; p_sha: string; p_pages: number; p_flagged: number[]; p_topics: Json };
        Returns: boolean;
      };
      record_personal_topic_completion: {
        Args: { p_course_id: string; p_owner_id: string; p_topic: number; p_correct: number };
        Returns: number;
      };
      has_personal_course_pilot_access: { Args: never; Returns: boolean };
      confirm_personal_pdf_topics: {
        Args: { p_course_id: string; p_topics: Json; p_acknowledge_text_issues: boolean };
        Returns: boolean;
      };
      advance_lesson: {
        Args: { p_attempt_id: string; p_question_id: string };
        Returns: Json;
      };
      is_catalog_admin: { Args: never; Returns: boolean };
      open_lesson: {
        Args: { p_course_id: string; p_topic_id: string };
        Returns: Json;
      };
      restart_lesson: {
        Args: { p_attempt_id: string; p_review: boolean };
        Returns: Json;
      };
      submit_lesson_answer: {
        Args: { p_answer: Json; p_attempt_id: string; p_question_id: string };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
