export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          admin_id: string | null
          created_at: string
          detail: Json | null
          id: number
          target: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          admin_id?: string | null
          created_at?: string
          detail?: Json | null
          id?: never
          target?: string | null
        }
        Update: {
          action?: string
          admin_id?: string | null
          created_at?: string
          detail?: Json | null
          id?: never
          target?: string | null
        }
        Relationships: []
      }
      admins: {
        Row: {
          created_at: string
          role: string
          team_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role: string
          team_name?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          role?: string
          team_name?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ai_usage_log: {
        Row: {
          audio_tokens: number | null
          created_at: string
          id: number
          input_tokens: number | null
          kind: string
          model: string | null
          ms: number | null
          ok: boolean
          output_tokens: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          audio_tokens?: number | null
          created_at?: string
          id?: never
          input_tokens?: number | null
          kind: string
          model?: string | null
          ms?: number | null
          ok: boolean
          output_tokens?: number | null
          user_id?: string | null
        }
        Update: {
          audio_tokens?: number | null
          created_at?: string
          id?: never
          input_tokens?: number | null
          kind?: string
          model?: string | null
          ms?: number | null
          ok?: boolean
          output_tokens?: number | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_usage_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_tickets: {
        Row: {
          announcement_id: string
          ticket_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          ticket_id: string
        }
        Update: {
          announcement_id?: string
          ticket_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_tickets_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
        ]
      }
      announcement_users: {
        Row: {
          announcement_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          announcement_id: string
          user_id: string
        }
        Update: {
          announcement_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_users_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "announcement_users_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          action: string
          action_value: string | null
          audience: string
          body_ar: string
          body_en: string | null
          created_at: string
          id: string
          push_failed: number
          push_sent: number
          schedule_id: string | null
          sent_by: string | null
          title_ar: string
          title_en: string | null
        }
        ComputedFields: never
        Insert: {
          action?: string
          action_value?: string | null
          audience: string
          body_ar: string
          body_en?: string | null
          created_at?: string
          id?: string
          push_failed?: number
          push_sent?: number
          schedule_id?: string | null
          sent_by?: string | null
          title_ar: string
          title_en?: string | null
        }
        Update: {
          action?: string
          action_value?: string | null
          audience?: string
          body_ar?: string
          body_en?: string | null
          created_at?: string
          id?: string
          push_failed?: number
          push_sent?: number
          schedule_id?: string | null
          sent_by?: string | null
          title_ar?: string
          title_en?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "announcements_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "scheduled_notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      app_config: {
        Row: {
          key: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      car_makes: {
        Row: {
          id: string
          is_active: boolean
          logo_path: string | null
          name_ar: string
          name_en: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          logo_path?: string | null
          name_ar: string
          name_en: string
          sort?: number
        }
        Update: {
          id?: string
          is_active?: boolean
          logo_path?: string | null
          name_ar?: string
          name_en?: string
          sort?: number
        }
        Relationships: []
      }
      car_models: {
        Row: {
          body_type: string
          id: string
          image_path: string | null
          is_active: boolean
          make_id: string
          name_ar: string
          name_en: string
        }
        ComputedFields: never
        Insert: {
          body_type: string
          id?: string
          image_path?: string | null
          is_active?: boolean
          make_id: string
          name_ar: string
          name_en: string
        }
        Update: {
          body_type?: string
          id?: string
          image_path?: string | null
          is_active?: boolean
          make_id?: string
          name_ar?: string
          name_en?: string
        }
        Relationships: [
          {
            foreignKeyName: "car_models_make_id_fkey"
            columns: ["make_id"]
            isOneToOne: false
            referencedRelation: "car_makes"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_items: {
        Row: {
          aliases: string[]
          flags: string[]
          fuel_types: string[] | null
          group_ar: string | null
          group_name: string | null
          id: string
          item_type: string
          name_ar: string
          name_en: string
          search_text: string | null
          subsystem: string | null
          subsystem_ar: string | null
          system_id: number | null
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          flags?: string[]
          fuel_types?: string[] | null
          group_ar?: string | null
          group_name?: string | null
          id: string
          item_type?: string
          name_ar: string
          name_en: string
          search_text?: never
          subsystem?: string | null
          subsystem_ar?: string | null
          system_id?: number | null
        }
        Update: {
          aliases?: string[]
          flags?: string[]
          fuel_types?: string[] | null
          group_ar?: string | null
          group_name?: string | null
          id?: string
          item_type?: string
          name_ar?: string
          name_en?: string
          search_text?: never
          subsystem?: string | null
          subsystem_ar?: string | null
          system_id?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "catalog_items_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      catalog_meta: {
        Row: {
          id: boolean
          version: number
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          version?: number
        }
        Update: {
          id?: boolean
          version?: number
        }
        Relationships: []
      }
      connect_leads: {
        Row: {
          company: string
          created_at: string
          fleet_size: string
          id: string
          kind: string
          lang: string
          name: string
          note: string | null
          phone: string
        }
        ComputedFields: never
        Insert: {
          company: string
          created_at?: string
          fleet_size: string
          id?: string
          kind: string
          lang: string
          name: string
          note?: string | null
          phone: string
        }
        Update: {
          company?: string
          created_at?: string
          fleet_size?: string
          id?: string
          kind?: string
          lang?: string
          name?: string
          note?: string | null
          phone?: string
        }
        Relationships: []
      }
      coupons: {
        Row: {
          code: string
          created_at: string
          ends_at: string | null
          is_active: boolean
          max_uses: number | null
          percent: number
          plan_id: string | null
          starts_at: string | null
          used_count: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          ends_at?: string | null
          is_active?: boolean
          max_uses?: number | null
          percent: number
          plan_id?: string | null
          starts_at?: string | null
          used_count?: number
        }
        Update: {
          code?: string
          created_at?: string
          ends_at?: string | null
          is_active?: boolean
          max_uses?: number | null
          percent?: number
          plan_id?: string | null
          starts_at?: string | null
          used_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "coupons_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          breakdown: Json | null
          category: string
          created_at: string
          currency: string
          description: string | null
          expense_date: string
          from_log: boolean
          full_tank: boolean
          id: string
          liters: number | null
          log_id: string | null
          odometer_reading: number | null
          receipt_url: string | null
          user_id: string
          vehicle_id: string
          visit_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          breakdown?: Json | null
          category?: string
          created_at?: string
          currency?: string
          description?: string | null
          expense_date?: string
          from_log?: boolean
          full_tank?: boolean
          id?: string
          liters?: number | null
          log_id?: string | null
          odometer_reading?: number | null
          receipt_url?: string | null
          user_id?: string
          vehicle_id: string
          visit_id?: string | null
        }
        Update: {
          amount?: number
          breakdown?: Json | null
          category?: string
          created_at?: string
          currency?: string
          description?: string | null
          expense_date?: string
          from_log?: boolean
          full_tank?: boolean
          id?: string
          liters?: number | null
          log_id?: string | null
          odometer_reading?: number | null
          receipt_url?: string | null
          user_id?: string
          vehicle_id?: string
          visit_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_log_id_fkey"
            columns: ["log_id"]
            isOneToOne: false
            referencedRelation: "maintenance_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "expenses_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_locks: {
        Row: {
          hidden: boolean
          id: string
          msg_ar: string
          msg_en: string
        }
        ComputedFields: never
        Insert: {
          hidden?: boolean
          id: string
          msg_ar?: string
          msg_en?: string
        }
        Update: {
          hidden?: boolean
          id?: string
          msg_ar?: string
          msg_en?: string
        }
        Relationships: []
      }
      fuel_prices: {
        Row: {
          changed_by: string | null
          grade: number
          id: number
          price: number
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          grade: number
          id?: never
          price: number
          starts_at?: string
        }
        Update: {
          changed_by?: string | null
          grade?: number
          id?: never
          price?: number
          starts_at?: string
        }
        Relationships: []
      }
      invite_failures: {
        Row: {
          at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          at?: string
          user_id: string
        }
        Update: {
          at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "invite_failures_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      job_types: {
        Row: {
          aliases: string[]
          category_ar: string
          category_en: string
          default_interval_km: number | null
          default_interval_months: number | null
          fuel_types: string[] | null
          id: string
          name_ar: string
          name_en: string
          search_text: string | null
          sort: number
          specialist_key: string
          suggested_items: string[]
          system_id: number | null
          tracked: boolean
        }
        ComputedFields: never
        Insert: {
          aliases?: string[]
          category_ar: string
          category_en: string
          default_interval_km?: number | null
          default_interval_months?: number | null
          fuel_types?: string[] | null
          id: string
          name_ar: string
          name_en: string
          search_text?: never
          sort: number
          specialist_key: string
          suggested_items?: string[]
          system_id?: number | null
          tracked?: boolean
        }
        Update: {
          aliases?: string[]
          category_ar?: string
          category_en?: string
          default_interval_km?: number | null
          default_interval_months?: number | null
          fuel_types?: string[] | null
          id?: string
          name_ar?: string
          name_en?: string
          search_text?: never
          sort?: number
          specialist_key?: string
          suggested_items?: string[]
          system_id?: number | null
          tracked?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "job_types_specialist_key_fkey"
            columns: ["specialist_key"]
            isOneToOne: false
            referencedRelation: "specialists"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "job_types_system_id_fkey"
            columns: ["system_id"]
            isOneToOne: false
            referencedRelation: "systems"
            referencedColumns: ["id"]
          },
        ]
      }
      jobs: {
        Row: {
          custom_name: string | null
          id: string
          job_type_id: string | null
          notes: string | null
          position: string | null
          sort: number
          specialist_key: string
          specialist_name: string | null
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          custom_name?: string | null
          id?: string
          job_type_id?: string | null
          notes?: string | null
          position?: string | null
          sort?: number
          specialist_key: string
          specialist_name?: string | null
          visit_id: string
        }
        Update: {
          custom_name?: string | null
          id?: string
          job_type_id?: string | null
          notes?: string | null
          position?: string | null
          sort?: number
          specialist_key?: string
          specialist_name?: string | null
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_job_type_id_fkey"
            columns: ["job_type_id"]
            isOneToOne: false
            referencedRelation: "job_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "jobs_specialist_key_fkey"
            columns: ["specialist_key"]
            isOneToOne: false
            referencedRelation: "specialists"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "jobs_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id"]
          },
        ]
      }
      line_items: {
        Row: {
          brand: string | null
          catalog_item_id: string | null
          condition: string | null
          id: string
          job_id: string
          name: string
          origin: string | null
          part_number: string | null
          qty: number
          total: number
          type: string
          unit: string | null
          unit_price: number | null
          warranty_months: number | null
        }
        ComputedFields: never
        Insert: {
          brand?: string | null
          catalog_item_id?: string | null
          condition?: string | null
          id?: string
          job_id: string
          name: string
          origin?: string | null
          part_number?: string | null
          qty?: number
          total?: number
          type: string
          unit?: string | null
          unit_price?: number | null
          warranty_months?: number | null
        }
        Update: {
          brand?: string | null
          catalog_item_id?: string | null
          condition?: string | null
          id?: string
          job_id?: string
          name?: string
          origin?: string | null
          part_number?: string | null
          qty?: number
          total?: number
          type?: string
          unit?: string | null
          unit_price?: number | null
          warranty_months?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "line_items_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_items_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "jobs"
            referencedColumns: ["id"]
          },
        ]
      }
      log_corrections: {
        Row: {
          corrected_at: string
          corrected_by: string
          field_name: string
          id: string
          log_id: string
          new_value: string | null
          old_value: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          corrected_at?: string
          corrected_by?: string
          field_name: string
          id?: string
          log_id: string
          new_value?: string | null
          old_value?: string | null
          reason?: string | null
        }
        Update: {
          corrected_at?: string
          corrected_by?: string
          field_name?: string
          id?: string
          log_id?: string
          new_value?: string | null
          old_value?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "log_corrections_corrected_by_fkey"
            columns: ["corrected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "log_corrections_log_id_fkey"
            columns: ["log_id"]
            isOneToOne: false
            referencedRelation: "maintenance_logs"
            referencedColumns: ["id"]
          },
        ]
      }
      log_locations: {
        Row: {
          created_at: string
          id: string
          kind: string
          lat: number
          lng: number
          record_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          lat: number
          lng: number
          record_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          lat?: number
          lng?: number
          record_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "log_locations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      maintenance_logs: {
        Row: {
          cost: number | null
          created_at: string
          currency: string
          description: string | null
          details: NonNullable<Json>
          id: string
          interval_km: number | null
          interval_months: number | null
          location: string | null
          odometer_reading: number | null
          parts_replaced: NonNullable<Json>
          photos: string[]
          service_date: string
          service_type_id: string | null
          source: string
          status: string
          title: string
          updated_at: string
          user_id: string
          vehicle_id: string
          voice_transcript: string | null
          copy_log_to_visit: string | null
        }
        ComputedFields: "copy_log_to_visit"
        Insert: {
          cost?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          details?: NonNullable<Json>
          id?: string
          interval_km?: number | null
          interval_months?: number | null
          location?: string | null
          odometer_reading?: number | null
          parts_replaced?: NonNullable<Json>
          photos?: string[]
          service_date?: string
          service_type_id?: string | null
          source?: string
          status?: string
          title: string
          updated_at?: string
          user_id?: string
          vehicle_id: string
          voice_transcript?: string | null
        }
        Update: {
          cost?: number | null
          created_at?: string
          currency?: string
          description?: string | null
          details?: NonNullable<Json>
          id?: string
          interval_km?: number | null
          interval_months?: number | null
          location?: string | null
          odometer_reading?: number | null
          parts_replaced?: NonNullable<Json>
          photos?: string[]
          service_date?: string
          service_type_id?: string | null
          source?: string
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          vehicle_id?: string
          voice_transcript?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "maintenance_logs_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_logs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "maintenance_logs_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      odometer_readings: {
        Row: {
          created_at: string
          id: string
          reading: number
          user_id: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reading: number
          user_id: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          id?: string
          reading?: number
          user_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "odometer_readings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "odometer_readings_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_manual: {
        Row: {
          id: boolean
          note_ar: string
          note_en: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          note_ar?: string
          note_en?: string
        }
        Update: {
          id?: boolean
          note_ar?: string
          note_en?: string
        }
        Relationships: []
      }
      payment_settings: {
        Row: {
          methods: string[]
          mode: string
          platform: string
          provider: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          methods?: string[]
          mode?: string
          platform: string
          provider?: string
          updated_at?: string
        }
        Update: {
          methods?: string[]
          mode?: string
          platform?: string
          provider?: string
          updated_at?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          coupon: string | null
          created_at: string
          id: string
          list_amount: number
          mode: string
          paid_at: string | null
          paymob_order_id: string | null
          paymob_txn_id: string | null
          period: string
          plan_id: string
          platform: string
          provider: string
          reference: string | null
          sale: boolean
          status: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          coupon?: string | null
          created_at?: string
          id?: string
          list_amount: number
          mode: string
          paid_at?: string | null
          paymob_order_id?: string | null
          paymob_txn_id?: string | null
          period: string
          plan_id: string
          platform: string
          provider: string
          reference?: string | null
          sale?: boolean
          status?: string
          user_id?: string | null
        }
        Update: {
          amount?: number
          coupon?: string | null
          created_at?: string
          id?: string
          list_amount?: number
          mode?: string
          paid_at?: string | null
          paymob_order_id?: string | null
          paymob_txn_id?: string | null
          period?: string
          plan_id?: string
          platform?: string
          provider?: string
          reference?: string | null
          sale?: boolean
          status?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_interest: {
        Row: {
          created_at: string
          plan_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          plan_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          plan_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_interest_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plan_interest_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          created_at: string
          desc_ar: string
          desc_en: string
          entitlements: NonNullable<Json>
          id: string
          is_active: boolean
          is_default: boolean
          is_popular: boolean
          name_ar: string
          name_en: string
          price_monthly: number | null
          price_yearly: number | null
          sale_ends_at: string | null
          sale_name_ar: string
          sale_name_en: string
          sale_price_monthly: number | null
          sale_price_yearly: number | null
          sale_starts_at: string | null
          sort: number
          trial_days: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          desc_ar?: string
          desc_en?: string
          entitlements?: NonNullable<Json>
          id: string
          is_active?: boolean
          is_default?: boolean
          is_popular?: boolean
          name_ar: string
          name_en: string
          price_monthly?: number | null
          price_yearly?: number | null
          sale_ends_at?: string | null
          sale_name_ar?: string
          sale_name_en?: string
          sale_price_monthly?: number | null
          sale_price_yearly?: number | null
          sale_starts_at?: string | null
          sort?: number
          trial_days?: number
        }
        Update: {
          created_at?: string
          desc_ar?: string
          desc_en?: string
          entitlements?: NonNullable<Json>
          id?: string
          is_active?: boolean
          is_default?: boolean
          is_popular?: boolean
          name_ar?: string
          name_en?: string
          price_monthly?: number | null
          price_yearly?: number | null
          sale_ends_at?: string | null
          sale_name_ar?: string
          sale_name_en?: string
          sale_price_monthly?: number | null
          sale_price_yearly?: number | null
          sale_starts_at?: string | null
          sort?: number
          trial_days?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          currency: string
          deleted_at: string | null
          full_name: string
          id: string
          language: string
          notification_prefs: NonNullable<Json>
          notifications_enabled: boolean
          onboarding_completed: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          currency?: string
          deleted_at?: string | null
          full_name?: string
          id: string
          language?: string
          notification_prefs?: NonNullable<Json>
          notifications_enabled?: boolean
          onboarding_completed?: boolean
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          currency?: string
          deleted_at?: string | null
          full_name?: string
          id?: string
          language?: string
          notification_prefs?: NonNullable<Json>
          notifications_enabled?: boolean
          onboarding_completed?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      push_tokens: {
        Row: {
          id: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          platform: string
          token: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          id?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      record_categories: {
        Row: {
          expense_code: string | null
          icon: string | null
          id: string
          name_ar: string
          name_en: string
          parent_id: string | null
          sort: number
        }
        ComputedFields: never
        Insert: {
          expense_code?: string | null
          icon?: string | null
          id?: string
          name_ar: string
          name_en: string
          parent_id?: string | null
          sort?: number
        }
        Update: {
          expense_code?: string | null
          icon?: string | null
          id?: string
          name_ar?: string
          name_en?: string
          parent_id?: string | null
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "record_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "record_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      reminders: {
        Row: {
          created_at: string
          description: string | null
          due_date: string | null
          due_odometer: number | null
          id: string
          notify_before_days: number
          repeat_interval_km: number | null
          repeat_interval_months: number | null
          service_type_id: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          due_date?: string | null
          due_odometer?: number | null
          id?: string
          notify_before_days?: number
          repeat_interval_km?: number | null
          repeat_interval_months?: number | null
          service_type_id?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id?: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          due_date?: string | null
          due_odometer?: number | null
          id?: string
          notify_before_days?: number
          repeat_interval_km?: number | null
          repeat_interval_months?: number | null
          service_type_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: false
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_notifications: {
        Row: {
          action: string
          action_value: string | null
          at_time: string
          audience: string
          body_ar: string
          body_en: string | null
          created_at: string
          created_by: string | null
          end_date: string | null
          every_n: number | null
          id: string
          max_count: number | null
          month_day: number | null
          next_run_at: string | null
          repeat: string
          sent_count: number
          start_date: string
          status: string
          title_ar: string
          title_en: string | null
          user_ids: string[]
          week_days: number[]
        }
        ComputedFields: never
        Insert: {
          action?: string
          action_value?: string | null
          at_time: string
          audience: string
          body_ar: string
          body_en?: string | null
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          every_n?: number | null
          id?: string
          max_count?: number | null
          month_day?: number | null
          next_run_at?: string | null
          repeat: string
          sent_count?: number
          start_date: string
          status?: string
          title_ar: string
          title_en?: string | null
          user_ids?: string[]
          week_days?: number[]
        }
        Update: {
          action?: string
          action_value?: string | null
          at_time?: string
          audience?: string
          body_ar?: string
          body_en?: string | null
          created_at?: string
          created_by?: string | null
          end_date?: string | null
          every_n?: number | null
          id?: string
          max_count?: number | null
          month_day?: number | null
          next_run_at?: string | null
          repeat?: string
          sent_count?: number
          start_date?: string
          status?: string
          title_ar?: string
          title_en?: string | null
          user_ids?: string[]
          week_days?: number[]
        }
        Relationships: []
      }
      service_type_job_map: {
        Row: {
          job_type_id: string
          service_type_id: string
        }
        ComputedFields: never
        Insert: {
          job_type_id: string
          service_type_id: string
        }
        Update: {
          job_type_id?: string
          service_type_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_type_job_map_job_type_id_fkey"
            columns: ["job_type_id"]
            isOneToOne: false
            referencedRelation: "job_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_type_job_map_service_type_id_fkey"
            columns: ["service_type_id"]
            isOneToOne: true
            referencedRelation: "service_types"
            referencedColumns: ["id"]
          },
        ]
      }
      service_types: {
        Row: {
          category: string
          category_id: string | null
          default_interval_km: number | null
          default_interval_months: number | null
          fields: string[]
          has_reminder: boolean
          icon: string
          id: string
          image_late: string | null
          image_ok: string | null
          image_soon: string | null
          is_active: boolean
          is_system: boolean
          name_ar: string
          name_en: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          category?: string
          category_id?: string | null
          default_interval_km?: number | null
          default_interval_months?: number | null
          fields?: string[]
          has_reminder?: boolean
          icon?: string
          id?: string
          image_late?: string | null
          image_ok?: string | null
          image_soon?: string | null
          is_active?: boolean
          is_system?: boolean
          name_ar: string
          name_en: string
          sort?: number
        }
        Update: {
          category?: string
          category_id?: string | null
          default_interval_km?: number | null
          default_interval_months?: number | null
          fields?: string[]
          has_reminder?: boolean
          icon?: string
          id?: string
          image_late?: string | null
          image_ok?: string | null
          image_soon?: string | null
          is_active?: boolean
          is_system?: boolean
          name_ar?: string
          name_en?: string
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "service_types_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "record_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      site_pages: {
        Row: {
          body_ar: string
          body_en: string
          is_published: boolean
          slug: string
          sort: number
          title_ar: string
          title_en: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_ar?: string
          body_en?: string
          is_published?: boolean
          slug: string
          sort?: number
          title_ar: string
          title_en: string
          updated_at?: string
        }
        Update: {
          body_ar?: string
          body_en?: string
          is_published?: boolean
          slug?: string
          sort?: number
          title_ar?: string
          title_en?: string
          updated_at?: string
        }
        Relationships: []
      }
      specialists: {
        Row: {
          key: string
          name_ar: string
          name_en: string
          shows_all_jobs: boolean
          sort: number
        }
        ComputedFields: never
        Insert: {
          key: string
          name_ar: string
          name_en: string
          shows_all_jobs?: boolean
          sort: number
        }
        Update: {
          key?: string
          name_ar?: string
          name_en?: string
          shows_all_jobs?: boolean
          sort?: number
        }
        Relationships: []
      }
      systems: {
        Row: {
          health_weight: number
          id: number
          name_ar: string
          name_en: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          health_weight?: number
          id: number
          name_ar: string
          name_en: string
          sort: number
        }
        Update: {
          health_weight?: number
          id?: number
          name_ar?: string
          name_en?: string
          sort?: number
        }
        Relationships: []
      }
      team_activity: {
        Row: {
          action: string
          actor: string | null
          created_at: string
          detail: Json | null
          id: number
          item_id: string
          via: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor?: string | null
          created_at?: string
          detail?: Json | null
          id?: never
          item_id: string
          via?: string
        }
        Update: {
          action?: string
          actor?: string | null
          created_at?: string
          detail?: Json | null
          id?: never
          item_id?: string
          via?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_activity_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "team_items"
            referencedColumns: ["id"]
          },
        ]
      }
      team_comments: {
        Row: {
          author: string | null
          body: string
          created_at: string
          id: string
          item_id: string
          via: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          body: string
          created_at?: string
          id?: string
          item_id: string
          via?: string
        }
        Update: {
          author?: string | null
          body?: string
          created_at?: string
          id?: string
          item_id?: string
          via?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_comments_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "team_items"
            referencedColumns: ["id"]
          },
        ]
      }
      team_files: {
        Row: {
          comment_id: string | null
          created_at: string
          id: string
          item_id: string
          mime: string
          path: string
          size: number
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          comment_id?: string | null
          created_at?: string
          id?: string
          item_id: string
          mime: string
          path: string
          size: number
          uploaded_by?: string | null
        }
        Update: {
          comment_id?: string | null
          created_at?: string
          id?: string
          item_id?: string
          mime?: string
          path?: string
          size?: number
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "team_files_comment_id_fkey"
            columns: ["comment_id"]
            isOneToOne: false
            referencedRelation: "team_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_files_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "team_items"
            referencedColumns: ["id"]
          },
        ]
      }
      team_items: {
        Row: {
          actual: string | null
          area: string | null
          build: string | null
          closed_at: string | null
          created_at: string
          created_by: string | null
          created_via: string
          details: string | null
          due_date: string | null
          expected: string | null
          id: string
          kind: string
          legacy_ref: string | null
          link_num: number | null
          num: number
          owner: string | null
          platform: string | null
          priority: string | null
          reported_by: string | null
          screen: string | null
          severity: string | null
          status: string
          steps: string | null
          task_type: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual?: string | null
          area?: string | null
          build?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          details?: string | null
          due_date?: string | null
          expected?: string | null
          id?: string
          kind: string
          legacy_ref?: string | null
          link_num?: number | null
          num?: never
          owner?: string | null
          platform?: string | null
          priority?: string | null
          reported_by?: string | null
          screen?: string | null
          severity?: string | null
          status: string
          steps?: string | null
          task_type?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          actual?: string | null
          area?: string | null
          build?: string | null
          closed_at?: string | null
          created_at?: string
          created_by?: string | null
          created_via?: string
          details?: string | null
          due_date?: string | null
          expected?: string | null
          id?: string
          kind?: string
          legacy_ref?: string | null
          link_num?: number | null
          num?: never
          owner?: string | null
          platform?: string | null
          priority?: string | null
          reported_by?: string | null
          screen?: string | null
          severity?: string | null
          status?: string
          steps?: string | null
          task_type?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_items_link_num_fkey"
            columns: ["link_num"]
            isOneToOne: false
            referencedRelation: "team_items"
            referencedColumns: ["num"]
          },
        ]
      }
      team_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          label: string
          last_used_at: string | null
          revoked_at: string | null
          user_id: string
          window_start: string
          window_uses: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          label: string
          last_used_at?: string | null
          revoked_at?: string | null
          user_id: string
          window_start?: string
          window_uses?: number
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          label?: string
          last_used_at?: string | null
          revoked_at?: string | null
          user_id?: string
          window_start?: string
          window_uses?: number
        }
        Relationships: []
      }
      team_upload_chunks: {
        Row: {
          bytes: string
          idx: number
          upload_id: string
        }
        ComputedFields: never
        Insert: {
          bytes: string
          idx: number
          upload_id: string
        }
        Update: {
          bytes?: string
          idx?: number
          upload_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_upload_chunks_upload_id_fkey"
            columns: ["upload_id"]
            isOneToOne: false
            referencedRelation: "team_uploads"
            referencedColumns: ["id"]
          },
        ]
      }
      team_uploads: {
        Row: {
          expires_at: string
          id: string
          item_num: number
          key_id: string
          mime: string
          sha256: string
          size: number
          status: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          id?: string
          item_num: number
          key_id: string
          mime: string
          sha256: string
          size: number
          status?: string
        }
        Update: {
          expires_at?: string
          id?: string
          item_num?: number
          key_id?: string
          mime?: string
          sha256?: string
          size?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_uploads_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "team_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      tracked_items: {
        Row: {
          catalog_item_id: string | null
          created_at: string
          id: string
          interval_km: number | null
          interval_months: number | null
          job_type_id: string | null
          last_done_date: string | null
          last_done_km: number | null
          last_done_visit_id: string | null
          snoozed_until: string | null
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          catalog_item_id?: string | null
          created_at?: string
          id?: string
          interval_km?: number | null
          interval_months?: number | null
          job_type_id?: string | null
          last_done_date?: string | null
          last_done_km?: number | null
          last_done_visit_id?: string | null
          snoozed_until?: string | null
          vehicle_id: string
        }
        Update: {
          catalog_item_id?: string | null
          created_at?: string
          id?: string
          interval_km?: number | null
          interval_months?: number | null
          job_type_id?: string | null
          last_done_date?: string | null
          last_done_km?: number | null
          last_done_visit_id?: string | null
          snoozed_until?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tracked_items_catalog_item_id_fkey"
            columns: ["catalog_item_id"]
            isOneToOne: false
            referencedRelation: "catalog_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracked_items_job_type_id_fkey"
            columns: ["job_type_id"]
            isOneToOne: false
            referencedRelation: "job_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracked_items_last_done_visit_id_fkey"
            columns: ["last_done_visit_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracked_items_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_plans: {
        Row: {
          expires_at: string | null
          plan_id: string
          source: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string | null
          plan_id: string
          source?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          expires_at?: string | null
          plan_id?: string
          source?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_plans_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_plans_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_invites: {
        Row: {
          code_hash: string
          created_at: string
          created_by: string
          expires_at: string
          id: string
          used_at: string | null
          used_by: string | null
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          used_at?: string | null
          used_by?: string | null
          vehicle_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          used_at?: string | null
          used_by?: string | null
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_invites_used_by_fkey"
            columns: ["used_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_invites_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_members: {
        Row: {
          added_at: string
          user_id: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          user_id: string
          vehicle_id: string
        }
        Update: {
          added_at?: string
          user_id?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_members_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_shares: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          includes_expenses: boolean
          share_token: string
          shared_by: string
          shared_with_email: string | null
          status: string
          vehicle_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          includes_expenses?: boolean
          share_token?: string
          shared_by?: string
          shared_with_email?: string | null
          status?: string
          vehicle_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          includes_expenses?: boolean
          share_token?: string
          shared_by?: string
          shared_with_email?: string | null
          status?: string
          vehicle_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_shares_shared_by_fkey"
            columns: ["shared_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_shares_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_types: {
        Row: {
          id: string
          image_path: string | null
          is_active: boolean
          name_ar: string
          name_en: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          id: string
          image_path?: string | null
          is_active?: boolean
          name_ar: string
          name_en: string
          sort?: number
        }
        Update: {
          id?: string
          image_path?: string | null
          is_active?: boolean
          name_ar?: string
          name_en?: string
          sort?: number
        }
        Relationships: []
      }
      vehicles: {
        Row: {
          car_model_id: string | null
          color: string | null
          created_at: string
          current_odometer: number
          daily_km_hint: number | null
          deleted_at: string | null
          fuel_grade: number | null
          fuel_type: string
          id: string
          is_primary: boolean
          locked_at: string | null
          make: string
          model: string
          nickname: string | null
          odometer_unit: string
          odometer_updated_at: string | null
          photo_url: string | null
          plate_number: string | null
          removed_records: number
          transmission: string | null
          updated_at: string
          user_id: string
          vehicle_type: string
          vin: string | null
          year: number
        }
        ComputedFields: never
        Insert: {
          car_model_id?: string | null
          color?: string | null
          created_at?: string
          current_odometer?: number
          daily_km_hint?: number | null
          deleted_at?: string | null
          fuel_grade?: number | null
          fuel_type?: string
          id?: string
          is_primary?: boolean
          locked_at?: string | null
          make: string
          model: string
          nickname?: string | null
          odometer_unit?: string
          odometer_updated_at?: string | null
          photo_url?: string | null
          plate_number?: string | null
          removed_records?: number
          transmission?: string | null
          updated_at?: string
          user_id?: string
          vehicle_type?: string
          vin?: string | null
          year: number
        }
        Update: {
          car_model_id?: string | null
          color?: string | null
          created_at?: string
          current_odometer?: number
          daily_km_hint?: number | null
          deleted_at?: string | null
          fuel_grade?: number | null
          fuel_type?: string
          id?: string
          is_primary?: boolean
          locked_at?: string | null
          make?: string
          model?: string
          nickname?: string | null
          odometer_unit?: string
          odometer_updated_at?: string | null
          photo_url?: string | null
          plate_number?: string | null
          removed_records?: number
          transmission?: string | null
          updated_at?: string
          user_id?: string
          vehicle_type?: string
          vin?: string | null
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_car_model_id_fkey"
            columns: ["car_model_id"]
            isOneToOne: false
            referencedRelation: "car_models"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      visit_corrections: {
        Row: {
          after: NonNullable<Json>
          before: NonNullable<Json>
          corrected_at: string
          corrected_by: string | null
          id: string
          legacy_correction_id: string | null
          reason: string
          visit_id: string
        }
        ComputedFields: never
        Insert: {
          after: NonNullable<Json>
          before: NonNullable<Json>
          corrected_at?: string
          corrected_by?: string | null
          id?: string
          legacy_correction_id?: string | null
          reason: string
          visit_id: string
        }
        Update: {
          after?: NonNullable<Json>
          before?: NonNullable<Json>
          corrected_at?: string
          corrected_by?: string | null
          id?: string
          legacy_correction_id?: string | null
          reason?: string
          visit_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "visit_corrections_corrected_by_fkey"
            columns: ["corrected_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visit_corrections_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "visits"
            referencedColumns: ["id"]
          },
        ]
      }
      visits: {
        Row: {
          copied: boolean
          created_at: string
          deleted_at: string | null
          id: string
          legacy_log_id: string | null
          needs_review: boolean
          notes: string | null
          odometer: number | null
          photos: string[]
          source: string
          updated_at: string
          user_id: string
          vehicle_id: string
          visit_date: string
          workshop_name: string | null
          workshop_phone: string | null
        }
        ComputedFields: never
        Insert: {
          copied?: boolean
          created_at?: string
          deleted_at?: string | null
          id?: string
          legacy_log_id?: string | null
          needs_review?: boolean
          notes?: string | null
          odometer?: number | null
          photos?: string[]
          source?: string
          updated_at?: string
          user_id?: string
          vehicle_id: string
          visit_date?: string
          workshop_name?: string | null
          workshop_phone?: string | null
        }
        Update: {
          copied?: boolean
          created_at?: string
          deleted_at?: string | null
          id?: string
          legacy_log_id?: string | null
          needs_review?: boolean
          notes?: string | null
          odometer?: number | null
          photos?: string[]
          source?: string
          updated_at?: string
          user_id?: string
          vehicle_id?: string
          visit_date?: string
          workshop_name?: string | null
          workshop_phone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "visits_legacy_log_id_fkey"
            columns: ["legacy_log_id"]
            isOneToOne: true
            referencedRelation: "maintenance_logs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "visits_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
        ]
      }
      voice_usage: {
        Row: {
          count: number
          day: string
          scans: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          day: string
          scans?: number
          user_id: string
        }
        Update: {
          count?: number
          day?: string
          scans?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voice_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      widget_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          last_used_at: string | null
          platform: string
          user_id: string
          window_start: string
          window_uses: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          last_used_at?: string | null
          platform: string
          user_id: string
          window_start?: string
          window_uses?: number
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          last_used_at?: string | null
          platform?: string
          user_id?: string
          window_start?: string
          window_uses?: number
        }
        Relationships: [
          {
            foreignKeyName: "widget_keys_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      fuel_prices_now: {
        Row: {
          grade: number | null
          price: number | null
          starts_at: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      accept_share: { Args: { token: string }; Returns: string }
      accept_vehicle_invite: { Args: { p_code: string }; Returns: string }
      active_sales: {
        Args: Record<PropertyKey, never>
        Returns: {
          plan_id: string
          sale_ends_at: string
          sale_name_ar: string
          sale_name_en: string
          sale_price_monthly: number
          sale_price_yearly: number
        }[]
      }
      admin_ai_settings_save: {
        Args: { p_billing: string; p_budget: number; p_prices: Json }
        Returns: undefined
      }
      admin_ai_usage: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_ai_users: {
        Args: { p_limit?: number; p_offset?: number }
        Returns: Json
      }
      admin_announcements: {
        Args: { p_limit?: number }
        Returns: {
          audience: string
          created_at: string
          id: string
          push_failed: number
          push_sent: number
          recipients: number
          title_ar: string
          title_en: string
        }[]
      }
      admin_delete_coupon: { Args: { p_code: string }; Returns: undefined }
      admin_list_admins: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          email: string
          full_name: string
          last_sign_in_at: string
          role: string
          team_name: string
          user_id: string
        }[]
      }
      admin_list_admins_page: {
        Args: { p_limit?: number; p_offset?: number; p_user?: string }
        Returns: {
          created_at: string
          email: string
          full_name: string
          last_sign_in_at: string
          role: string
          team_name: string
          total: number
          user_id: string
        }[]
      }
      admin_location_areas: {
        Args: Record<PropertyKey, never>
        Returns: {
          lat: number
          lng: number
          people: number
          records: number
        }[]
      }
      admin_location_people: {
        Args: { p_days?: number; p_kind?: string; p_points: Json }
        Returns: number
      }
      admin_location_points: {
        Args: { p_days?: number; p_kind?: string }
        Returns: {
          day: string
          kind: string
          lat: number
          lng: number
        }[]
      }
      admin_log: {
        Args: { p_action: string; p_detail?: Json; p_target: string }
        Returns: undefined
      }
      admin_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_remove_admin: { Args: { p_user: string }; Returns: undefined }
      admin_review_payment: {
        Args: { p_action: string; p_payment: string }
        Returns: undefined
      }
      admin_role: { Args: Record<PropertyKey, never>; Returns: string }
      admin_save_coupon: {
        Args: {
          p_active: boolean
          p_code: string
          p_ends: string
          p_max: number
          p_percent: number
          p_plan: string
          p_starts: string
        }
        Returns: undefined
      }
      admin_set_fuel_price: {
        Args: { p_grade: number; p_price: number }
        Returns: undefined
      }
      admin_set_job_interval: {
        Args: { p_job: string; p_km: number; p_months: number }
        Returns: undefined
      }
      admin_set_manual_note: {
        Args: { p_ar: string; p_en: string }
        Returns: undefined
      }
      admin_set_payment_setting: {
        Args: {
          p_live_ready?: boolean
          p_methods: string[]
          p_mode: string
          p_platform: string
          p_provider: string
        }
        Returns: undefined
      }
      admin_set_role: {
        Args: { p_role: string; p_team?: string; p_user: string }
        Returns: undefined
      }
      admin_set_user_plan: {
        Args: { p_expires: string; p_plan: string; p_user: string }
        Returns: undefined
      }
      admin_type_usage: {
        Args: Record<PropertyKey, never>
        Returns: {
          models: number
          type: string
          vehicles: number
        }[]
      }
      admin_update_profile: {
        Args: { p_name: string; p_user: string }
        Returns: undefined
      }
      admin_user_ai_days: {
        Args: { p_limit?: number; p_offset?: number; p_user: string }
        Returns: Json
      }
      admin_user_detail: { Args: { p_user: string }; Returns: Json }
      admin_user_list: {
        Args: { p_limit: number; p_offset: number; p_search: string }
        Returns: {
          admin_role: string
          created_at: string
          email: string
          full_name: string
          id: string
          last_sign_in_at: string
          logs: number
          plan_id: string
          suspended: boolean
          total: number
          vehicles: number
        }[]
      }
      admin_user_logs: {
        Args: { p_limit?: number; p_offset?: number; p_user: string }
        Returns: Json
      }
      admin_visit_rows: {
        Args: { p_limit: number; p_offset: number; p_user: string }
        Returns: Json
      }
      backfill_v2_from_logs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      bump_scan_usage: { Args: Record<PropertyKey, never>; Returns: number }
      bump_voice_usage: { Args: Record<PropertyKey, never>; Returns: number }
      can_edit_catalog: { Args: Record<PropertyKey, never>; Returns: boolean }
      can_use_vehicle: { Args: { v: string }; Returns: boolean }
      cancel_my_payment: { Args: { p_payment: string }; Returns: undefined }
      cancel_vehicle_invite: { Args: { p_invite: string }; Returns: undefined }
      car_health: { Args: { p_vehicle_id: string }; Returns: Json }
      claim_due_notifications: {
        Args: Record<PropertyKey, never>
        Returns: {
          action: string
          action_value: string | null
          at_time: string
          audience: string
          body_ar: string
          body_en: string | null
          created_at: string
          created_by: string | null
          end_date: string | null
          every_n: number | null
          id: string
          max_count: number | null
          month_day: number | null
          next_run_at: string | null
          repeat: string
          sent_count: number
          start_date: string
          status: string
          title_ar: string
          title_en: string | null
          user_ids: string[]
          week_days: number[]
        }[]
        SetofOptions: {
          from: "*"
          to: "scheduled_notifications"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      confirm_visit_reading: {
        Args: { p_visit_id: string }
        Returns: undefined
      }
      copy_log_to_visit: {
        Args: {
          l: Omit<
            Database["public"]["Tables"]["maintenance_logs"]["Row"],
            Database["public"]["Tables"]["maintenance_logs"]["ComputedFields"]
          >
        }
        Returns: string
      }
      correct_log: {
        Args: { changes: Json; log_id: string; reason: string }
        Returns: undefined
      }
      correct_reading: {
        Args: { p_km: number; p_vehicle: string }
        Returns: undefined
      }
      create_vehicle_invite: { Args: { p_vehicle: string }; Returns: string }
      create_widget_key: { Args: { p_platform: string }; Returns: string }
      delete_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      end_refunded_plan: { Args: { p_payment: string }; Returns: undefined }
      fix_visit_reading: {
        Args: { p_km: number; p_visit_id: string }
        Returns: undefined
      }
      get_share: {
        Args: { token: string }
        Returns: {
          expires_at: string
          includes_expenses: boolean
          log_count: number
          make: string
          model: string
          nickname: string
          own: boolean
          removed_records: number
          shared_by_name: string
          vehicle_id: string
          vehicle_type: string
          year: number
        }[]
      }
      grant_paid_plan: { Args: { p_payment: string }; Returns: undefined }
      hand_records_to_owner: {
        Args: { p_user: string; p_vehicle?: string }
        Returns: undefined
      }
      has_family: { Args: { p_user: string }; Returns: boolean }
      has_role: { Args: { roles: string[] }; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_vehicle_owner: { Args: { v: string }; Returns: boolean }
      item_health: {
        Args: {
          interval_km: number
          interval_months: number
          last_date: string
          last_km: number
          odometer: number
          today: string
        }
        Returns: {
          due_date: string
          health: number
          remaining_days: number
          remaining_km: number
          state: string
        }[]
      }
      keep_vehicles: { Args: { p_keep: string[] }; Returns: undefined }
      log_ai_usage:
        | {
            Args: { p_kind: string; p_ms: number; p_ok: boolean }
            Returns: undefined
          }
        | {
            Args: {
              p_audio: number
              p_in: number
              p_kind: string
              p_model: string
              p_ms: number
              p_ok: boolean
              p_out: number
            }
            Returns: undefined
          }
      my_deleted_items: {
        Args: Record<PropertyKey, never>
        Returns: {
          amount: number
          deleted_at: string
          id: string
          item_date: string
          kind: string
          purge_at: string
          title: string
          title_ar: string
          title_en: string
          vehicle_id: string
        }[]
      }
      my_entitlements: { Args: Record<PropertyKey, never>; Returns: Json }
      my_feature: { Args: { p_key: string }; Returns: boolean }
      my_limit: { Args: { p_key: string }; Returns: number }
      my_quote: {
        Args: { p_coupon?: string; p_period: string; p_plan: string }
        Returns: {
          amount: number
          coupon: string
          error: string
          list_amount: number
          sale: boolean
        }[]
      }
      my_receipts_to_keep: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      normalize_ar: { Args: { t: string }; Returns: string }
      owns_log: { Args: { l: string }; Returns: boolean }
      owns_vehicle: { Args: { v: string }; Returns: boolean }
      paused_family_cars: {
        Args: Record<PropertyKey, never>
        Returns: {
          mine: boolean
          name: string
          vehicle_id: string
        }[]
      }
      payment_config: {
        Args: { p_platform: string }
        Returns: {
          methods: string[]
          mode: string
          note_ar: string
          note_en: string
          provider: string
        }[]
      }
      plan_entitlements: { Args: { p_user: string }; Returns: Json }
      plan_price: {
        Args: { p_plan: string; p_yearly?: boolean }
        Returns: number
      }
      price_quote: {
        Args: {
          p_coupon?: string
          p_period: string
          p_plan: string
          p_user: string
        }
        Returns: {
          amount: number
          coupon: string
          error: string
          list_amount: number
          sale: boolean
        }[]
      }
      purge_soft_deleted: { Args: Record<PropertyKey, never>; Returns: Json }
      receipt_on_my_car: { Args: { p_name: string }; Returns: boolean }
      recompute_tracked: { Args: { p_vehicle_id: string }; Returns: undefined }
      register_push_token: {
        Args: { p_platform: string; p_token: string }
        Returns: undefined
      }
      remove_push_token: { Args: { p_token: string }; Returns: undefined }
      remove_vehicle_member: {
        Args: { p_user: string; p_vehicle: string }
        Returns: undefined
      }
      require_admin: { Args: Record<PropertyKey, never>; Returns: undefined }
      require_pii_admin: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      restore_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      restore_vehicle: { Args: { p_vehicle_id: string }; Returns: undefined }
      restore_visit: { Args: { p_visit_id: string }; Returns: undefined }
      revoke_widget_keys: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      save_visit: { Args: { p: Json }; Returns: string }
      scan_usage_month: { Args: Record<PropertyKey, never>; Returns: number }
      schedule_next: {
        Args: {
          p_after: string
          s: Omit<
            Database["public"]["Tables"]["scheduled_notifications"]["Row"],
            Database["public"]["Tables"]["scheduled_notifications"]["ComputedFields"]
          >
        }
        Returns: string
      }
      search_catalog: {
        Args: { max_rows?: number; p_vehicle_id?: string; q: string }
        Returns: {
          id: string
          item_type: string
          kind: string
          name_ar: string
          name_en: string
          specialist_key: string
          system_id: number
        }[]
      }
      search_text: {
        Args: { aliases: string[]; name_ar: string; name_en: string }
        Returns: string
      }
      set_app_update: {
        Args: { min_version: string; required_after: string }
        Returns: undefined
      }
      set_business_card: { Args: { card: Json }; Returns: undefined }
      set_store_links: {
        Args: { android: string; gallery: string; ios: string }
        Returns: undefined
      }
      share_snapshot: { Args: { p: Json; p_costs: boolean }; Returns: Json }
      shares_a_car_with: { Args: { other: string }; Returns: boolean }
      soft_delete_my_account: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      soft_delete_vehicle: {
        Args: { p_vehicle_id: string }
        Returns: undefined
      }
      soft_delete_visit: { Args: { p_visit_id: string }; Returns: undefined }
      start_trial: { Args: Record<PropertyKey, never>; Returns: string }
      step_back_reading: {
        Args: {
          p_floor: number
          p_from: number
          p_since?: string
          p_skip: string
          p_vehicle: string
        }
        Returns: undefined
      }
      submit_manual_payment: {
        Args: {
          p_coupon: string
          p_period: string
          p_plan: string
          p_platform: string
          p_reference: string
        }
        Returns: string
      }
      team_closed: { Args: { s: string }; Returns: boolean }
      team_comment: {
        Args: { p_body: string; p_num: number; p_via?: string }
        Returns: Json
      }
      team_file_add: {
        Args: {
          p_comment?: string
          p_mime: string
          p_num: number
          p_path: string
          p_size: number
          p_via?: string
        }
        Returns: Json
      }
      team_file_delete: {
        Args: { p_file_id: string; p_num: number; p_via?: string }
        Returns: Json
      }
      team_get: { Args: { p_num: number }; Returns: Json }
      team_key_create: { Args: { p_label: string }; Returns: string }
      team_key_list: { Args: Record<PropertyKey, never>; Returns: Json }
      team_key_revoke: { Args: { p_id: string }; Returns: undefined }
      team_list: {
        Args: { p_filters?: Json; p_kind?: string; p_limit?: number }
        Returns: Json
      }
      team_list_page: {
        Args: {
          p_filters?: Json
          p_kind?: string
          p_limit?: number
          p_offset?: number
        }
        Returns: Json
      }
      team_mcp: {
        Args: { p_action: string; p_args?: Json; p_key: string }
        Returns: Json
      }
      team_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      team_require_writer: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      team_save: { Args: { p_item: Json; p_via?: string }; Returns: Json }
      team_who: { Args: { uid: string }; Returns: string }
      tracked_health: {
        Args: { p_vehicle_id: string }
        Returns: {
          catalog_item_id: string
          due_date: string
          health: number
          interval_km: number
          interval_months: number
          job_type_id: string
          last_done_date: string
          last_done_km: number
          remaining_days: number
          remaining_km: number
          state: string
          system_id: number
          tracked_item_id: string
          weight: number
        }[]
      }
      vehicle_lock_state: { Args: Record<PropertyKey, never>; Returns: Json }
      vehicle_people: {
        Args: { p_vehicle: string }
        Returns: {
          is_owner: boolean
          name: string
          user_id: string
        }[]
      }
      visit_snapshot: { Args: { p_visit_id: string }; Returns: Json }
      voice_usage_month: { Args: Record<PropertyKey, never>; Returns: number }
      voice_usage_today: { Args: Record<PropertyKey, never>; Returns: number }
      widget_action: {
        Args: {
          p_action: string
          p_key: string
          p_km?: number
          p_service?: string
          p_title?: string
          p_vehicle: string
        }
        Returns: Json
      }
      write_visit_expense: { Args: { p_visit_id: string }; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
