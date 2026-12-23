// This file was auto-generated. Do not edit.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      answers: {
        Row: {
          audio: string | null
          audio_type: string | null
          envelope_id: string
          question: string
          question_no: number
          words: string | null
        }
        Insert: {
          audio?: string | null
          audio_type?: string | null
          envelope_id: string
          question: string
          question_no: number
          words?: string | null
        }
        Update: {
          audio?: string | null
          audio_type?: string | null
          envelope_id?: string
          question?: string
          question_no?: number
          words?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "answers_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
        ]
      }
      children: {
        Row: {
          id: string
          name: string
          opens_at: string
          parent_id: string | null
        }
        Insert: {
          id?: string
          name: string
          opens_at: string
          parent_id?: string | null
        }
        Update: {
          id?: string
          name?: string
          opens_at?: string
          parent_id?: string | null
        }
        Relationships: []
      }
      envelopes: {
        Row: {
          age: number
          child_id: string
          id: string
          sealed_at: string
        }
        Insert: {
          age: number
          child_id: string
          id?: string
          sealed_at?: string
        }
        Update: {
          age?: number
          child_id?: string
          id?: string
          sealed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "envelopes_child_id_fkey"
            columns: ["child_id"]
            isOneToOne: false
            referencedRelation: "children"
            referencedColumns: ["id"]
          },
        ]
      }
      letter_bodies: {
        Row: {
          body: string
          letter_id: string
        }
        Insert: {
          body: string
          letter_id: string
        }
        Update: {
          body?: string
          letter_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "letter_bodies_letter_id_fkey"
            columns: ["letter_id"]
            isOneToOne: true
            referencedRelation: "letters"
            referencedColumns: ["id"]
          },
        ]
      }
      letters: {
        Row: {
          author_id: string
          author_name: string
          claim_token: string
          id: string
          open_at: string
          recipient_id: string | null
          recipient_label: string
          seal_color: string
          sealed_at: string
          title: string
        }
        Insert: {
          author_id?: string
          author_name?: string
          claim_token?: string
          id?: string
          open_at: string
          recipient_id?: string | null
          recipient_label?: string
          seal_color?: string
          sealed_at?: string
          title: string
        }
        Update: {
          author_id?: string
          author_name?: string
          claim_token?: string
          id?: string
          open_at?: string
          recipient_id?: string | null
          recipient_label?: string
          seal_color?: string
          sealed_at?: string
          title?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      age_at: { Args: { p_at?: string; p_opens_at: string }; Returns: number }
      claim_letter: { Args: { p_token: string }; Returns: string }
      open_answers: {
        Args: { p_child_id: string; p_question_no?: number }
        Returns: {
          age: number
          audio: string
          audio_type: string
          question: string
          question_no: number
          words: string
        }[]
      }
      open_letter: {
        Args: { p_letter_id: string }
        Returns: {
          body: string
        }[]
      }
      peek_letter: {
        Args: { p_token: string }
        Returns: {
          author_name: string
          claimed: boolean
          open_at: string
          recipient_label: string
          seal_color: string
        }[]
      }
      seal_envelope: {
        Args: { p_answers: Json; p_child_id: string }
        Returns: string
      }
      seal_letter: {
        Args: {
          p_body: string
          p_open_at: string
          p_recipient_label?: string
          p_seal_color?: string
          p_title: string
        }
        Returns: string
      }
      server_now: { Args: never; Returns: string }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalAmplify">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
