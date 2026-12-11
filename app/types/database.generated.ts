// Generated from the Supabase SQL migrations by scripts/generate-database-types.mjs.
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      application_forms: {
        Row: {
          id: string
          transaction_id: string
          submitted_by: string | null
          full_name: string
          email: string | null
          phone: string
          address: string | null
          id_type: string | null
          id_number: string | null
          next_of_kin_name: string | null
          next_of_kin_phone: string | null
          next_of_kin_relationship: string | null
          agreed_price: number
          payment_arrangement: string | null
          declaration_accepted: boolean
          signature_name: string | null
          signature_method: string
          status: string
          staff_remarks: string | null
          created_at: string
          updated_at: string
          supporting_path: string | null
          customer_correction: string | null
          passport_path: string | null
          kyc_details: Json
          advisor_signed_copy: boolean
        }
        Insert: {
          id?: string
          transaction_id: string
          submitted_by?: string | null
          full_name: string
          email?: string | null
          phone: string
          address?: string | null
          id_type?: string | null
          id_number?: string | null
          next_of_kin_name?: string | null
          next_of_kin_phone?: string | null
          next_of_kin_relationship?: string | null
          agreed_price: number
          payment_arrangement?: string | null
          declaration_accepted?: boolean
          signature_name?: string | null
          signature_method?: string
          status?: string
          staff_remarks?: string | null
          created_at?: string
          updated_at?: string
          supporting_path?: string | null
          customer_correction?: string | null
          passport_path?: string | null
          kyc_details?: Json
          advisor_signed_copy?: boolean
        }
        Update: {
          id?: string
          transaction_id?: string
          submitted_by?: string | null
          full_name?: string
          email?: string | null
          phone?: string
          address?: string | null
          id_type?: string | null
          id_number?: string | null
          next_of_kin_name?: string | null
          next_of_kin_phone?: string | null
          next_of_kin_relationship?: string | null
          agreed_price?: number
          payment_arrangement?: string | null
          declaration_accepted?: boolean
          signature_name?: string | null
          signature_method?: string
          status?: string
          staff_remarks?: string | null
          created_at?: string
          updated_at?: string
          supporting_path?: string | null
          customer_correction?: string | null
          passport_path?: string | null
          kyc_details?: Json
          advisor_signed_copy?: boolean
        }
        Relationships: [
          { foreignKeyName: "application_forms_submitted_by_fkey"; columns: ["submitted_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "application_forms_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: true; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      application_submissions: {
        Row: {
          id: string
          application_id: string
          submitted_by: string
          snapshot: Json
          submitted_at: string
        }
        Insert: {
          id?: string
          application_id: string
          submitted_by: string
          snapshot: Json
          submitted_at?: string
        }
        Update: {
          id?: string
          application_id?: string
          submitted_by?: string
          snapshot?: Json
          submitted_at?: string
        }
        Relationships: [
          { foreignKeyName: "application_submissions_application_id_fkey"; columns: ["application_id"]; isOneToOne: false; referencedRelation: "application_forms"; referencedColumns: ["id"] },
          { foreignKeyName: "application_submissions_submitted_by_fkey"; columns: ["submitted_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      audit_logs: {
        Row: {
          id: string
          action: string
          entity: string
          entity_id: string | null
          user_id: string | null
          user_role: string | null
          old_value: Json | null
          new_value: Json | null
          remarks: string | null
          created_at: string
        }
        Insert: {
          id?: string
          action: string
          entity: string
          entity_id?: string | null
          user_id?: string | null
          user_role?: string | null
          old_value?: Json | null
          new_value?: Json | null
          remarks?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          action?: string
          entity?: string
          entity_id?: string | null
          user_id?: string | null
          user_role?: string | null
          old_value?: Json | null
          new_value?: Json | null
          remarks?: string | null
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "audit_logs_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      client_accounts: {
        Row: {
          id: string
          customer_id: string
          account_serial: number
          account_number: string | null
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          customer_id: string
          account_serial?: number
          account_number?: string | null
          created_by: string
          created_at?: string
        }
        Update: {
          id?: string
          customer_id?: string
          account_serial?: number
          account_number?: string | null
          created_by?: string
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "client_accounts_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "client_accounts_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: true; referencedRelation: "customers"; referencedColumns: ["id"] },
        ]
      }
      client_files: {
        Row: {
          id: string
          transaction_id: string
          first_receipt_id: string
          opened_by: string
          opened_at: string
          account_id: string
        }
        Insert: {
          id?: string
          transaction_id: string
          first_receipt_id: string
          opened_by: string
          opened_at?: string
          account_id: string
        }
        Update: {
          id?: string
          transaction_id?: string
          first_receipt_id?: string
          opened_by?: string
          opened_at?: string
          account_id?: string
        }
        Relationships: [
          { foreignKeyName: "client_files_account_id_fkey"; columns: ["account_id"]; isOneToOne: false; referencedRelation: "client_accounts"; referencedColumns: ["id"] },
          { foreignKeyName: "client_files_first_receipt_id_fkey"; columns: ["first_receipt_id"]; isOneToOne: true; referencedRelation: "payment_receipts"; referencedColumns: ["id"] },
          { foreignKeyName: "client_files_opened_by_fkey"; columns: ["opened_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "client_files_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: true; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      concession_approvals: {
        Row: {
          id: string
          concession_id: string
          decided_by: string
          decision: string
          amount: number | null
          comment: string | null
          created_at: string
          decided_by_role: string
        }
        Insert: {
          id?: string
          concession_id: string
          decided_by: string
          decision: string
          amount?: number | null
          comment?: string | null
          created_at?: string
          decided_by_role: string
        }
        Update: {
          id?: string
          concession_id?: string
          decided_by?: string
          decision?: string
          amount?: number | null
          comment?: string | null
          created_at?: string
          decided_by_role?: string
        }
        Relationships: [
          { foreignKeyName: "concession_approvals_concession_id_fkey"; columns: ["concession_id"]; isOneToOne: false; referencedRelation: "concession_requests"; referencedColumns: ["id"] },
          { foreignKeyName: "concession_approvals_director_id_fkey"; columns: ["decided_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      concession_negotiations: {
        Row: {
          id: string
          concession_id: string
          actor_id: string | null
          actor_role: string | null
          event_type: string
          amount: number | null
          comment: string | null
          created_ts: string
        }
        Insert: {
          id?: string
          concession_id: string
          actor_id?: string | null
          actor_role?: string | null
          event_type: string
          amount?: number | null
          comment?: string | null
          created_ts?: string
        }
        Update: {
          id?: string
          concession_id?: string
          actor_id?: string | null
          actor_role?: string | null
          event_type?: string
          amount?: number | null
          comment?: string | null
          created_ts?: string
        }
        Relationships: [
          { foreignKeyName: "concession_negotiations_actor_id_fkey"; columns: ["actor_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "concession_negotiations_concession_id_fkey"; columns: ["concession_id"]; isOneToOne: false; referencedRelation: "concession_requests"; referencedColumns: ["id"] },
        ]
      }
      concession_requests: {
        Row: {
          id: string
          transaction_id: string
          standard_price_at_request: number
          proposed_amount: number
          discount_amount: number
          discount_percent: number
          reason: string
          remarks: string | null
          status: string
          hod_remarks: string | null
          counteroffer_amount: number | null
          customer_decision: string | null
          customer_decision_at: string | null
          approved_amount: number | null
          approved_by: string | null
          approved_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          counteroffer_token: string | null
          counteroffer_message: string | null
          counteroffer_reply: string | null
        }
        Insert: {
          id?: string
          transaction_id: string
          standard_price_at_request: number
          proposed_amount: number
          discount_amount?: number
          discount_percent?: number
          reason: string
          remarks?: string | null
          status?: string
          hod_remarks?: string | null
          counteroffer_amount?: number | null
          customer_decision?: string | null
          customer_decision_at?: string | null
          approved_amount?: number | null
          approved_by?: string | null
          approved_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          counteroffer_token?: string | null
          counteroffer_message?: string | null
          counteroffer_reply?: string | null
        }
        Update: {
          id?: string
          transaction_id?: string
          standard_price_at_request?: number
          proposed_amount?: number
          discount_amount?: number
          discount_percent?: number
          reason?: string
          remarks?: string | null
          status?: string
          hod_remarks?: string | null
          counteroffer_amount?: number | null
          customer_decision?: string | null
          customer_decision_at?: string | null
          approved_amount?: number | null
          approved_by?: string | null
          approved_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          counteroffer_token?: string | null
          counteroffer_message?: string | null
          counteroffer_reply?: string | null
        }
        Relationships: [
          { foreignKeyName: "concession_requests_approved_by_fkey"; columns: ["approved_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "concession_requests_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "concession_requests_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: false; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      construction_daily_reports: {
        Row: {
          id: string
          construction_id: string
          report_date: string
          milestone_id: string | null
          activities: string
          work_completed: string
          materials_used: string
          observations: string
          challenges: string
          next_activities: string
          status: string
          submitted_by: string
          submitted_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          construction_id: string
          report_date: string
          milestone_id?: string | null
          activities?: string
          work_completed?: string
          materials_used?: string
          observations?: string
          challenges?: string
          next_activities?: string
          status?: string
          submitted_by: string
          submitted_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          construction_id?: string
          report_date?: string
          milestone_id?: string | null
          activities?: string
          work_completed?: string
          materials_used?: string
          observations?: string
          challenges?: string
          next_activities?: string
          status?: string
          submitted_by?: string
          submitted_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "construction_daily_reports_construction_id_fkey"; columns: ["construction_id"]; isOneToOne: false; referencedRelation: "construction_records"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_daily_reports_milestone_id_fkey"; columns: ["milestone_id"]; isOneToOne: false; referencedRelation: "construction_milestones"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_daily_reports_submitted_by_fkey"; columns: ["submitted_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      construction_documents: {
        Row: {
          id: string
          construction_id: string
          milestone_id: string | null
          title: string
          description: string
          category: string
          storage_path: string
          mime_type: string
          file_size: number
          visibility: string
          uploaded_by: string
          created_at: string
        }
        Insert: {
          id?: string
          construction_id: string
          milestone_id?: string | null
          title: string
          description?: string
          category: string
          storage_path: string
          mime_type: string
          file_size: number
          visibility?: string
          uploaded_by: string
          created_at?: string
        }
        Update: {
          id?: string
          construction_id?: string
          milestone_id?: string | null
          title?: string
          description?: string
          category?: string
          storage_path?: string
          mime_type?: string
          file_size?: number
          visibility?: string
          uploaded_by?: string
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "construction_documents_construction_id_fkey"; columns: ["construction_id"]; isOneToOne: false; referencedRelation: "construction_records"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_documents_milestone_id_fkey"; columns: ["milestone_id"]; isOneToOne: false; referencedRelation: "construction_milestones"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_documents_uploaded_by_fkey"; columns: ["uploaded_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      construction_management_remarks: {
        Row: {
          id: string
          construction_id: string
          body: string
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          construction_id: string
          body: string
          created_by: string
          created_at?: string
        }
        Update: {
          id?: string
          construction_id?: string
          body?: string
          created_by?: string
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "construction_management_remarks_construction_id_fkey"; columns: ["construction_id"]; isOneToOne: false; referencedRelation: "construction_records"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_management_remarks_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      construction_milestone_templates: {
        Row: {
          id: string
          property_type: string
          sequence: number
          name: string
          description: string
          weight: number
          is_active: boolean
          created_by: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          property_type?: string
          sequence: number
          name: string
          description?: string
          weight: number
          is_active?: boolean
          created_by?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          property_type?: string
          sequence?: number
          name?: string
          description?: string
          weight?: number
          is_active?: boolean
          created_by?: string | null
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "construction_milestone_templates_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      construction_milestones: {
        Row: {
          id: string
          construction_id: string
          template_id: string | null
          sequence: number
          name: string
          description: string
          weight: number
          planned_start: string | null
          planned_completion: string | null
          actual_start: string | null
          actual_completion: string | null
          progress: number
          status: string
          assigned_officer_id: string | null
          progress_remarks: string | null
          client_visible: boolean
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          construction_id: string
          template_id?: string | null
          sequence: number
          name: string
          description?: string
          weight: number
          planned_start?: string | null
          planned_completion?: string | null
          actual_start?: string | null
          actual_completion?: string | null
          progress?: number
          status?: string
          assigned_officer_id?: string | null
          progress_remarks?: string | null
          client_visible?: boolean
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          construction_id?: string
          template_id?: string | null
          sequence?: number
          name?: string
          description?: string
          weight?: number
          planned_start?: string | null
          planned_completion?: string | null
          actual_start?: string | null
          actual_completion?: string | null
          progress?: number
          status?: string
          assigned_officer_id?: string | null
          progress_remarks?: string | null
          client_visible?: boolean
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "construction_milestones_assigned_officer_id_fkey"; columns: ["assigned_officer_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_milestones_construction_id_fkey"; columns: ["construction_id"]; isOneToOne: false; referencedRelation: "construction_records"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_milestones_template_id_fkey"; columns: ["template_id"]; isOneToOne: false; referencedRelation: "construction_milestone_templates"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_milestones_updated_by_fkey"; columns: ["updated_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      construction_progress_updates: {
        Row: {
          id: string
          construction_id: string
          milestone_id: string | null
          previous_progress: number | null
          new_progress: number | null
          previous_status: string | null
          new_status: string | null
          remarks: string
          reason: string | null
          client_visible: boolean
          created_by: string
          created_at: string
        }
        Insert: {
          id?: string
          construction_id: string
          milestone_id?: string | null
          previous_progress?: number | null
          new_progress?: number | null
          previous_status?: string | null
          new_status?: string | null
          remarks?: string
          reason?: string | null
          client_visible?: boolean
          created_by: string
          created_at?: string
        }
        Update: {
          id?: string
          construction_id?: string
          milestone_id?: string | null
          previous_progress?: number | null
          new_progress?: number | null
          previous_status?: string | null
          new_status?: string | null
          remarks?: string
          reason?: string | null
          client_visible?: boolean
          created_by?: string
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "construction_progress_updates_construction_id_fkey"; columns: ["construction_id"]; isOneToOne: false; referencedRelation: "construction_records"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_progress_updates_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_progress_updates_milestone_id_fkey"; columns: ["milestone_id"]; isOneToOne: false; referencedRelation: "construction_milestones"; referencedColumns: ["id"] },
        ]
      }
      construction_records: {
        Row: {
          id: string
          transaction_id: string
          customer_id: string
          client_account_id: string | null
          project_id: string
          advisor_id: string
          property_type: string
          property_unit: string | null
          tracking_type: string
          status: string
          assigned_officer_id: string | null
          commencement_date: string | null
          expected_completion_date: string | null
          completed_at: string | null
          handed_over_at: string | null
          overall_progress: number
          last_updated_by: string | null
          created_at: string
          updated_at: string
          current_milestone_id: string | null
        }
        Insert: {
          id?: string
          transaction_id: string
          customer_id: string
          client_account_id?: string | null
          project_id: string
          advisor_id: string
          property_type?: string
          property_unit?: string | null
          tracking_type: string
          status: string
          assigned_officer_id?: string | null
          commencement_date?: string | null
          expected_completion_date?: string | null
          completed_at?: string | null
          handed_over_at?: string | null
          overall_progress?: number
          last_updated_by?: string | null
          created_at?: string
          updated_at?: string
          current_milestone_id?: string | null
        }
        Update: {
          id?: string
          transaction_id?: string
          customer_id?: string
          client_account_id?: string | null
          project_id?: string
          advisor_id?: string
          property_type?: string
          property_unit?: string | null
          tracking_type?: string
          status?: string
          assigned_officer_id?: string | null
          commencement_date?: string | null
          expected_completion_date?: string | null
          completed_at?: string | null
          handed_over_at?: string | null
          overall_progress?: number
          last_updated_by?: string | null
          created_at?: string
          updated_at?: string
          current_milestone_id?: string | null
        }
        Relationships: [
          { foreignKeyName: "construction_records_advisor_id_fkey"; columns: ["advisor_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_records_assigned_officer_id_fkey"; columns: ["assigned_officer_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_records_client_account_id_fkey"; columns: ["client_account_id"]; isOneToOne: false; referencedRelation: "client_accounts"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_records_current_milestone_id_fkey"; columns: ["current_milestone_id"]; isOneToOne: false; referencedRelation: "construction_milestones"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_records_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "customers"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_records_last_updated_by_fkey"; columns: ["last_updated_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_records_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "property_projects"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_records_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: true; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      construction_weekly_reports: {
        Row: {
          id: string
          construction_id: string
          period_start: string
          period_end: string
          previous_progress: number
          current_progress: number
          activities_completed: string
          current_stage: string
          challenges: string
          next_activities: string
          management_remarks: string
          client_summary: string | null
          status: string
          prepared_by: string
          submitted_at: string | null
          published_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          construction_id: string
          period_start: string
          period_end: string
          previous_progress: number
          current_progress: number
          activities_completed?: string
          current_stage?: string
          challenges?: string
          next_activities?: string
          management_remarks?: string
          client_summary?: string | null
          status?: string
          prepared_by: string
          submitted_at?: string | null
          published_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          construction_id?: string
          period_start?: string
          period_end?: string
          previous_progress?: number
          current_progress?: number
          activities_completed?: string
          current_stage?: string
          challenges?: string
          next_activities?: string
          management_remarks?: string
          client_summary?: string | null
          status?: string
          prepared_by?: string
          submitted_at?: string | null
          published_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "construction_weekly_reports_construction_id_fkey"; columns: ["construction_id"]; isOneToOne: false; referencedRelation: "construction_records"; referencedColumns: ["id"] },
          { foreignKeyName: "construction_weekly_reports_prepared_by_fkey"; columns: ["prepared_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      customer_enquiries: {
        Row: {
          id: string
          customer_id: string | null
          project_id: string | null
          message: string | null
          status: string
          assigned_advisor_id: string | null
          created_at: string
          contact_name: string | null
          contact_phone: string | null
          requester_id: string | null
        }
        Insert: {
          id?: string
          customer_id?: string | null
          project_id?: string | null
          message?: string | null
          status?: string
          assigned_advisor_id?: string | null
          created_at?: string
          contact_name?: string | null
          contact_phone?: string | null
          requester_id?: string | null
        }
        Update: {
          id?: string
          customer_id?: string | null
          project_id?: string | null
          message?: string | null
          status?: string
          assigned_advisor_id?: string | null
          created_at?: string
          contact_name?: string | null
          contact_phone?: string | null
          requester_id?: string | null
        }
        Relationships: [
          { foreignKeyName: "customer_enquiries_assigned_advisor_id_fkey"; columns: ["assigned_advisor_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "customer_enquiries_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "customers"; referencedColumns: ["id"] },
          { foreignKeyName: "customer_enquiries_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "property_projects"; referencedColumns: ["id"] },
          { foreignKeyName: "customer_enquiries_requester_id_fkey"; columns: ["requester_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      customers: {
        Row: {
          id: string
          profile_id: string | null
          full_name: string
          email: string | null
          phone: string
          address: string | null
          occupation: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          profile_id?: string | null
          full_name: string
          email?: string | null
          phone: string
          address?: string | null
          occupation?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          profile_id?: string | null
          full_name?: string
          email?: string | null
          phone?: string
          address?: string | null
          occupation?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "customers_profile_id_fkey"; columns: ["profile_id"]; isOneToOne: true; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      department_members: {
        Row: {
          department_id: string
          profile_id: string
          supervisor_id: string | null
        }
        Insert: {
          department_id: string
          profile_id: string
          supervisor_id?: string | null
        }
        Update: {
          department_id?: string
          profile_id?: string
          supervisor_id?: string | null
        }
        Relationships: [
          { foreignKeyName: "department_members_department_id_fkey"; columns: ["department_id"]; isOneToOne: false; referencedRelation: "departments"; referencedColumns: ["id"] },
          { foreignKeyName: "department_members_profile_id_fkey"; columns: ["profile_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "department_members_supervisor_id_fkey"; columns: ["supervisor_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      departments: {
        Row: {
          id: string
          name: string
          code: string
          description: string | null
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          code: string
          description?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          code?: string
          description?: string | null
          created_at?: string
        }
        Relationships: []
      }
      document_signatures: {
        Row: {
          id: string
          agreement_id: string
          agreement_version: number
          department: string
          signed_by: string
          signed_by_role: string | null
          comments: string | null
          created_at: string
          integrity_hash: string | null
        }
        Insert: {
          id?: string
          agreement_id: string
          agreement_version: number
          department: string
          signed_by: string
          signed_by_role?: string | null
          comments?: string | null
          created_at?: string
          integrity_hash?: string | null
        }
        Update: {
          id?: string
          agreement_id?: string
          agreement_version?: number
          department?: string
          signed_by?: string
          signed_by_role?: string | null
          comments?: string | null
          created_at?: string
          integrity_hash?: string | null
        }
        Relationships: [
          { foreignKeyName: "document_signatures_agreement_id_fkey"; columns: ["agreement_id"]; isOneToOne: false; referencedRelation: "sales_agreements"; referencedColumns: ["id"] },
          { foreignKeyName: "document_signatures_signed_by_fkey"; columns: ["signed_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      document_versions: {
        Row: {
          id: string
          entity: string
          entity_id: string
          version: number
          file_path: string | null
          note: string | null
          created_by: string | null
          created_at: string
          snapshot: Json | null
        }
        Insert: {
          id?: string
          entity: string
          entity_id: string
          version: number
          file_path?: string | null
          note?: string | null
          created_by?: string | null
          created_at?: string
          snapshot?: Json | null
        }
        Update: {
          id?: string
          entity?: string
          entity_id?: string
          version?: number
          file_path?: string | null
          note?: string | null
          created_by?: string | null
          created_at?: string
          snapshot?: Json | null
        }
        Relationships: [
          { foreignKeyName: "document_versions_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      finance_client_access_requests: {
        Row: {
          id: string
          customer_id: string
          transaction_id: string | null
          requested_by: string
          reason: string
          status: string
          reviewed_by: string | null
          review_remarks: string | null
          reviewed_at: string | null
          expires_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          customer_id: string
          transaction_id?: string | null
          requested_by: string
          reason: string
          status?: string
          reviewed_by?: string | null
          review_remarks?: string | null
          reviewed_at?: string | null
          expires_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          customer_id?: string
          transaction_id?: string | null
          requested_by?: string
          reason?: string
          status?: string
          reviewed_by?: string | null
          review_remarks?: string | null
          reviewed_at?: string | null
          expires_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "finance_client_access_requests_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "customers"; referencedColumns: ["id"] },
          { foreignKeyName: "finance_client_access_requests_requested_by_fkey"; columns: ["requested_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "finance_client_access_requests_reviewed_by_fkey"; columns: ["reviewed_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "finance_client_access_requests_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: false; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      inspection_bookings: {
        Row: {
          id: string
          customer_id: string | null
          full_name: string
          phone: string
          project_id: string | null
          preferred_date: string
          preferred_time: string
          remarks: string | null
          status: string
          assigned_advisor_id: string | null
          created_at: string
          requester_id: string | null
        }
        Insert: {
          id?: string
          customer_id?: string | null
          full_name: string
          phone: string
          project_id?: string | null
          preferred_date: string
          preferred_time: string
          remarks?: string | null
          status?: string
          assigned_advisor_id?: string | null
          created_at?: string
          requester_id?: string | null
        }
        Update: {
          id?: string
          customer_id?: string | null
          full_name?: string
          phone?: string
          project_id?: string | null
          preferred_date?: string
          preferred_time?: string
          remarks?: string | null
          status?: string
          assigned_advisor_id?: string | null
          created_at?: string
          requester_id?: string | null
        }
        Relationships: [
          { foreignKeyName: "inspection_bookings_assigned_advisor_id_fkey"; columns: ["assigned_advisor_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "inspection_bookings_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "customers"; referencedColumns: ["id"] },
          { foreignKeyName: "inspection_bookings_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "property_projects"; referencedColumns: ["id"] },
          { foreignKeyName: "inspection_bookings_requester_id_fkey"; columns: ["requester_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      investment_documents: {
        Row: {
          id: string
          transaction_id: string
          title: string
          description: string | null
          status: string
          file_path: string | null
          issued_by: string | null
          issued_at: string | null
          created_at: string
        }
        Insert: {
          id?: string
          transaction_id: string
          title: string
          description?: string | null
          status?: string
          file_path?: string | null
          issued_by?: string | null
          issued_at?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          transaction_id?: string
          title?: string
          description?: string | null
          status?: string
          file_path?: string | null
          issued_by?: string | null
          issued_at?: string | null
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "investment_documents_issued_by_fkey"; columns: ["issued_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "investment_documents_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: false; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      memo_message_attachments: {
        Row: {
          id: string
          message_id: string
          storage_path: string
          media_type: string
        }
        Insert: {
          id?: string
          message_id: string
          storage_path: string
          media_type: string
        }
        Update: {
          id?: string
          message_id?: string
          storage_path?: string
          media_type?: string
        }
        Relationships: [
          { foreignKeyName: "memo_message_attachments_message_id_fkey"; columns: ["message_id"]; isOneToOne: false; referencedRelation: "memo_messages"; referencedColumns: ["id"] },
        ]
      }
      memo_messages: {
        Row: {
          id: string
          thread_id: string
          sender_id: string
          body: string
          created_at: string
        }
        Insert: {
          id?: string
          thread_id: string
          sender_id: string
          body: string
          created_at?: string
        }
        Update: {
          id?: string
          thread_id?: string
          sender_id?: string
          body?: string
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "memo_messages_sender_id_fkey"; columns: ["sender_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "memo_messages_thread_id_fkey"; columns: ["thread_id"]; isOneToOne: false; referencedRelation: "memo_threads"; referencedColumns: ["id"] },
        ]
      }
      memo_threads: {
        Row: {
          id: string
          created_by: string
          recipient_id: string
          subject: string
          updated_at: string
        }
        Insert: {
          id?: string
          created_by: string
          recipient_id: string
          subject: string
          updated_at?: string
        }
        Update: {
          id?: string
          created_by?: string
          recipient_id?: string
          subject?: string
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "memo_threads_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "memo_threads_recipient_id_fkey"; columns: ["recipient_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      notifications: {
        Row: {
          id: string
          user_id: string
          title: string
          body: string | null
          entity: string | null
          entity_id: string | null
          link: string | null
          is_read: boolean
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          title: string
          body?: string | null
          entity?: string | null
          entity_id?: string | null
          link?: string | null
          is_read?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          title?: string
          body?: string | null
          entity?: string | null
          entity_id?: string | null
          link?: string | null
          is_read?: boolean
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "notifications_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      offer_letters: {
        Row: {
          id: string
          transaction_id: string
          offer_reference: string
          version: number
          customer_name: string
          customer_address: string | null
          project_name: string
          interested_unit: string | null
          agreed_price: number
          payment_arrangement: string | null
          terms: string | null
          status: string
          issued_by: string | null
          issued_at: string | null
          customer_acknowledged_at: string | null
          created_at: string
          signed_offer_path: string | null
          acceptance_method: string | null
          area_sqm: number | null
          property_location: string | null
          property_type: string | null
          unit_count: number | null
          payment_account: Json | null
          issuer_name: string | null
          signer_name: string | null
        }
        Insert: {
          id?: string
          transaction_id: string
          offer_reference: string
          version?: number
          customer_name: string
          customer_address?: string | null
          project_name: string
          interested_unit?: string | null
          agreed_price: number
          payment_arrangement?: string | null
          terms?: string | null
          status?: string
          issued_by?: string | null
          issued_at?: string | null
          customer_acknowledged_at?: string | null
          created_at?: string
          signed_offer_path?: string | null
          acceptance_method?: string | null
          area_sqm?: number | null
          property_location?: string | null
          property_type?: string | null
          unit_count?: number | null
          payment_account?: Json | null
          issuer_name?: string | null
          signer_name?: string | null
        }
        Update: {
          id?: string
          transaction_id?: string
          offer_reference?: string
          version?: number
          customer_name?: string
          customer_address?: string | null
          project_name?: string
          interested_unit?: string | null
          agreed_price?: number
          payment_arrangement?: string | null
          terms?: string | null
          status?: string
          issued_by?: string | null
          issued_at?: string | null
          customer_acknowledged_at?: string | null
          created_at?: string
          signed_offer_path?: string | null
          acceptance_method?: string | null
          area_sqm?: number | null
          property_location?: string | null
          property_type?: string | null
          unit_count?: number | null
          payment_account?: Json | null
          issuer_name?: string | null
          signer_name?: string | null
        }
        Relationships: [
          { foreignKeyName: "offer_letters_issued_by_fkey"; columns: ["issued_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "offer_letters_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: false; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      payment_plans: {
        Row: {
          id: string
          transaction_id: string
          offer_id: string
          arrangement: string | null
          agreed_price: number
          accepted_at: string
        }
        Insert: {
          id?: string
          transaction_id: string
          offer_id: string
          arrangement?: string | null
          agreed_price: number
          accepted_at: string
        }
        Update: {
          id?: string
          transaction_id?: string
          offer_id?: string
          arrangement?: string | null
          agreed_price?: number
          accepted_at?: string
        }
        Relationships: [
          { foreignKeyName: "payment_plans_offer_id_fkey"; columns: ["offer_id"]; isOneToOne: false; referencedRelation: "offer_letters"; referencedColumns: ["id"] },
          { foreignKeyName: "payment_plans_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: true; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      payment_receipts: {
        Row: {
          id: string
          payment_id: string
          receipt_number: string
          amount: number
          issued_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          payment_id: string
          receipt_number: string
          amount: number
          issued_by?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          payment_id?: string
          receipt_number?: string
          amount?: number
          issued_by?: string | null
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "payment_receipts_issued_by_fkey"; columns: ["issued_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "payment_receipts_payment_id_fkey"; columns: ["payment_id"]; isOneToOne: true; referencedRelation: "payments"; referencedColumns: ["id"] },
        ]
      }
      payment_verifications: {
        Row: {
          payment_id: string
          officer_id: string
          verified_at: string
        }
        Insert: {
          payment_id: string
          officer_id: string
          verified_at?: string
        }
        Update: {
          payment_id?: string
          officer_id?: string
          verified_at?: string
        }
        Relationships: [
          { foreignKeyName: "payment_verifications_officer_id_fkey"; columns: ["officer_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "payment_verifications_payment_id_fkey"; columns: ["payment_id"]; isOneToOne: true; referencedRelation: "payments"; referencedColumns: ["id"] },
        ]
      }
      payments: {
        Row: {
          id: string
          transaction_id: string
          submitted_by: string | null
          payment_type: string
          amount: number
          bank_transfer_reference: string | null
          evidence_path: string | null
          status: string
          verified_by: string | null
          verified_at: string | null
          verification_remarks: string | null
          created_at: string
        }
        Insert: {
          id?: string
          transaction_id: string
          submitted_by?: string | null
          payment_type: string
          amount: number
          bank_transfer_reference?: string | null
          evidence_path?: string | null
          status?: string
          verified_by?: string | null
          verified_at?: string | null
          verification_remarks?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          transaction_id?: string
          submitted_by?: string | null
          payment_type?: string
          amount?: number
          bank_transfer_reference?: string | null
          evidence_path?: string | null
          status?: string
          verified_by?: string | null
          verified_at?: string | null
          verification_remarks?: string | null
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "payments_submitted_by_fkey"; columns: ["submitted_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "payments_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: false; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
          { foreignKeyName: "payments_verified_by_fkey"; columns: ["verified_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
      permissions: {
        Row: {
          id: string
          key: string
          description: string
        }
        Insert: {
          id: string
          key: string
          description: string
        }
        Update: {
          id?: string
          key?: string
          description?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          id: string
          email: string
          first_name: string
          last_name: string
          phone: string | null
          status: string
          system_role: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email: string
          first_name: string
          last_name: string
          phone?: string | null
          status?: string
          system_role?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          email?: string
          first_name?: string
          last_name?: string
          phone?: string | null
          status?: string
          system_role?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "profiles_system_role_fkey"; columns: ["system_role"]; isOneToOne: false; referencedRelation: "roles"; referencedColumns: ["key"] },
        ]
      }
      property_allocation_maps: {
        Row: {
          id: string
          transaction_id: string
          version: number
          plot: string
          street: string
          file_path: string
          recorded_by: string
          created_at: string
        }
        Insert: {
          id?: string
          transaction_id: string
          version: number
          plot: string
          street: string
          file_path: string
          recorded_by: string
          created_at?: string
        }
        Update: {
          id?: string
          transaction_id?: string
          version?: number
          plot?: string
          street?: string
          file_path?: string
          recorded_by?: string
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "property_allocation_maps_recorded_by_fkey"; columns: ["recorded_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "property_allocation_maps_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: false; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      property_projects: {
        Row: {
          id: string
          name: string
          location: string
          category: string
          description: string | null
          standard_price: number
          property_types: (string)[]
          status: string
          image_url: string | null
          created_by: string | null
          created_at: string
          updated_at: string
          parent_project_id: string | null
          company_code: string
        }
        Insert: {
          id?: string
          name: string
          location: string
          category: string
          description?: string | null
          standard_price: number
          property_types?: (string)[]
          status?: string
          image_url?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          parent_project_id?: string | null
          company_code?: string
        }
        Update: {
          id?: string
          name?: string
          location?: string
          category?: string
          description?: string | null
          standard_price?: number
          property_types?: (string)[]
          status?: string
          image_url?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
          parent_project_id?: string | null
          company_code?: string
        }
        Relationships: [
          { foreignKeyName: "property_projects_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "property_projects_parent_project_id_fkey"; columns: ["parent_project_id"]; isOneToOne: false; referencedRelation: "property_projects"; referencedColumns: ["id"] },
        ]
      }
      property_transactions: {
        Row: {
          id: string
          reference_number: string
          prospect_id: string
          customer_id: string
          advisor_id: string
          project_id: string
          stage: string
          standard_price: number
          proposed_amount: number | null
          approved_amount: number | null
          final_price: number | null
          concession_status: string | null
          application_status: string | null
          offer_status: string | null
          payment_status: string
          agreement_status: string | null
          documentation_status: string | null
          created_at: string
          updated_at: string
          repeat_of_transaction_id: string | null
        }
        Insert: {
          id?: string
          reference_number: string
          prospect_id: string
          customer_id: string
          advisor_id: string
          project_id: string
          stage?: string
          standard_price: number
          proposed_amount?: number | null
          approved_amount?: number | null
          final_price?: number | null
          concession_status?: string | null
          application_status?: string | null
          offer_status?: string | null
          payment_status?: string
          agreement_status?: string | null
          documentation_status?: string | null
          created_at?: string
          updated_at?: string
          repeat_of_transaction_id?: string | null
        }
        Update: {
          id?: string
          reference_number?: string
          prospect_id?: string
          customer_id?: string
          advisor_id?: string
          project_id?: string
          stage?: string
          standard_price?: number
          proposed_amount?: number | null
          approved_amount?: number | null
          final_price?: number | null
          concession_status?: string | null
          application_status?: string | null
          offer_status?: string | null
          payment_status?: string
          agreement_status?: string | null
          documentation_status?: string | null
          created_at?: string
          updated_at?: string
          repeat_of_transaction_id?: string | null
        }
        Relationships: [
          { foreignKeyName: "property_transactions_advisor_id_fkey"; columns: ["advisor_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "property_transactions_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "customers"; referencedColumns: ["id"] },
          { foreignKeyName: "property_transactions_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "property_projects"; referencedColumns: ["id"] },
          { foreignKeyName: "property_transactions_prospect_id_fkey"; columns: ["prospect_id"]; isOneToOne: true; referencedRelation: "prospects"; referencedColumns: ["id"] },
          { foreignKeyName: "property_transactions_prospect_owner_fkey"; columns: ["prospect_id","advisor_id"]; isOneToOne: false; referencedRelation: "prospects"; referencedColumns: ["id","advisor_id"] },
          { foreignKeyName: "property_transactions_repeat_of_transaction_id_fkey"; columns: ["repeat_of_transaction_id"]; isOneToOne: false; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      prospects: {
        Row: {
          id: string
          reference_number: string
          customer_id: string
          enquiry_id: string | null
          advisor_id: string
          project_id: string
          interested_unit: string | null
          standard_price: number
          proposed_amount: number | null
          payment_arrangement: string | null
          lead_source: string | null
          price_accepted: boolean
          negotiation_required: boolean
          remarks: string | null
          status: string
          created_at: string
          updated_at: string
          area_sqm: number | null
          property_type: string | null
        }
        Insert: {
          id?: string
          reference_number: string
          customer_id: string
          enquiry_id?: string | null
          advisor_id?: string
          project_id: string
          interested_unit?: string | null
          standard_price: number
          proposed_amount?: number | null
          payment_arrangement?: string | null
          lead_source?: string | null
          price_accepted?: boolean
          negotiation_required?: boolean
          remarks?: string | null
          status?: string
          created_at?: string
          updated_at?: string
          area_sqm?: number | null
          property_type?: string | null
        }
        Update: {
          id?: string
          reference_number?: string
          customer_id?: string
          enquiry_id?: string | null
          advisor_id?: string
          project_id?: string
          interested_unit?: string | null
          standard_price?: number
          proposed_amount?: number | null
          payment_arrangement?: string | null
          lead_source?: string | null
          price_accepted?: boolean
          negotiation_required?: boolean
          remarks?: string | null
          status?: string
          created_at?: string
          updated_at?: string
          area_sqm?: number | null
          property_type?: string | null
        }
        Relationships: [
          { foreignKeyName: "prospects_advisor_id_fkey"; columns: ["advisor_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "prospects_customer_id_fkey"; columns: ["customer_id"]; isOneToOne: false; referencedRelation: "customers"; referencedColumns: ["id"] },
          { foreignKeyName: "prospects_enquiry_id_fkey"; columns: ["enquiry_id"]; isOneToOne: false; referencedRelation: "customer_enquiries"; referencedColumns: ["id"] },
          { foreignKeyName: "prospects_project_id_fkey"; columns: ["project_id"]; isOneToOne: false; referencedRelation: "property_projects"; referencedColumns: ["id"] },
        ]
      }
      reference_counters: {
        Row: {
          prefix: string
          last_number: number
        }
        Insert: {
          prefix: string
          last_number?: number
        }
        Update: {
          prefix?: string
          last_number?: number
        }
        Relationships: []
      }
      role_permissions: {
        Row: {
          role_id: string
          permission_id: string
        }
        Insert: {
          role_id: string
          permission_id: string
        }
        Update: {
          role_id?: string
          permission_id?: string
        }
        Relationships: [
          { foreignKeyName: "role_permissions_permission_id_fkey"; columns: ["permission_id"]; isOneToOne: false; referencedRelation: "permissions"; referencedColumns: ["id"] },
          { foreignKeyName: "role_permissions_role_id_fkey"; columns: ["role_id"]; isOneToOne: false; referencedRelation: "roles"; referencedColumns: ["id"] },
        ]
      }
      roles: {
        Row: {
          id: string
          key: string
          name: string
          department_id: string | null
          rank: number
          is_default: boolean
        }
        Insert: {
          id: string
          key: string
          name: string
          department_id?: string | null
          rank?: number
          is_default?: boolean
        }
        Update: {
          id?: string
          key?: string
          name?: string
          department_id?: string | null
          rank?: number
          is_default?: boolean
        }
        Relationships: [
          { foreignKeyName: "roles_department_id_fkey"; columns: ["department_id"]; isOneToOne: false; referencedRelation: "departments"; referencedColumns: ["id"] },
        ]
      }
      sales_agreements: {
        Row: {
          id: string
          transaction_id: string
          version: number
          status: string
          admin_signed_by: string | null
          admin_signed_at: string | null
          admin_comments: string | null
          finance_signed_by: string | null
          finance_signed_at: string | null
          finance_comments: string | null
          prepared_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          transaction_id: string
          version?: number
          status?: string
          admin_signed_by?: string | null
          admin_signed_at?: string | null
          admin_comments?: string | null
          finance_signed_by?: string | null
          finance_signed_at?: string | null
          finance_comments?: string | null
          prepared_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          transaction_id?: string
          version?: number
          status?: string
          admin_signed_by?: string | null
          admin_signed_at?: string | null
          admin_comments?: string | null
          finance_signed_by?: string | null
          finance_signed_at?: string | null
          finance_comments?: string | null
          prepared_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          { foreignKeyName: "sales_agreements_admin_signed_by_fkey"; columns: ["admin_signed_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "sales_agreements_finance_signed_by_fkey"; columns: ["finance_signed_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "sales_agreements_prepared_by_fkey"; columns: ["prepared_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "sales_agreements_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: true; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      system_settings: {
        Row: {
          key: string
          value: Json
        }
        Insert: {
          key: string
          value: Json
        }
        Update: {
          key?: string
          value?: Json
        }
        Relationships: []
      }
      transaction_stage_history: {
        Row: {
          id: string
          transaction_id: string
          from_stage: string | null
          to_stage: string
          performed_by: string | null
          performed_by_role: string | null
          remarks: string | null
          created_at: string
        }
        Insert: {
          id?: string
          transaction_id: string
          from_stage?: string | null
          to_stage: string
          performed_by?: string | null
          performed_by_role?: string | null
          remarks?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          transaction_id?: string
          from_stage?: string | null
          to_stage?: string
          performed_by?: string | null
          performed_by_role?: string | null
          remarks?: string | null
          created_at?: string
        }
        Relationships: [
          { foreignKeyName: "transaction_stage_history_performed_by_fkey"; columns: ["performed_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "transaction_stage_history_transaction_id_fkey"; columns: ["transaction_id"]; isOneToOne: false; referencedRelation: "property_transactions"; referencedColumns: ["id"] },
        ]
      }
      user_roles: {
        Row: {
          user_id: string
          role_id: string
          assigned_by: string | null
          assigned_at: string
        }
        Insert: {
          user_id: string
          role_id: string
          assigned_by?: string | null
          assigned_at?: string
        }
        Update: {
          user_id?: string
          role_id?: string
          assigned_by?: string | null
          assigned_at?: string
        }
        Relationships: [
          { foreignKeyName: "user_roles_assigned_by_fkey"; columns: ["assigned_by"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
          { foreignKeyName: "user_roles_role_id_fkey"; columns: ["role_id"]; isOneToOne: false; referencedRelation: "roles"; referencedColumns: ["id"] },
          { foreignKeyName: "user_roles_user_id_fkey"; columns: ["user_id"]; isOneToOne: false; referencedRelation: "profiles"; referencedColumns: ["id"] },
        ]
      }
    }
    Views: Record<never, never>
    Functions: {
      erp_approve_project: { Args: { project: string }; Returns: undefined }
      erp_assign_role: { Args: { target_user: string; role_key: string }; Returns: undefined }
      erp_assign_unassigned_marketing_advisors: { Args: Record<never, never>; Returns: undefined }
      erp_can_read_sale: { Args: { advisor: string; customer: string; stage: string }; Returns: boolean }
      erp_client_allocation_map_transactions: { Args: { transaction_ids: (string)[] }; Returns: { transaction_id: string }[] }
      erp_client_construction_document: { Args: { target_document: string }; Returns: Json }
      erp_client_construction_list: { Args: Record<never, never>; Returns: Json }
      erp_client_construction_progress: { Args: { target_record: string }; Returns: Json }
      erp_client_folder: { Args: { client_number: string }; Returns: Json }
      erp_concession: { Args: { target: string; command: string; payload: Json }; Returns: string }
      erp_construction_can_manage: { Args: Record<never, never>; Returns: boolean }
      erp_construction_summary: { Args: Record<never, never>; Returns: Json }
      erp_finance_can_read_sale: { Args: { target_transaction: string; target_customer: string }; Returns: boolean }
      erp_finance_has_client_access: { Args: { target_customer: string; viewer: string }; Returns: boolean }
      erp_has_permission: { Args: { permission_key: string }; Returns: boolean }
      erp_link_customer: { Args: Record<never, never>; Returns: undefined }
      erp_manage_intake: { Args: { record_id: string; kind: string; new_status: string; advisor: string; new_date: string; new_time: string }; Returns: undefined }
      erp_memo_directory: { Args: Record<never, never>; Returns: { id: string; name: string; role: string }[] }
      erp_memo_inbox: { Args: { page_number: number }; Returns: { id: string; subject: string; updated_at: string; colleague: string; colleague_role: string; unread: number }[] }
      erp_memo_staff: { Args: Record<never, never>; Returns: boolean }
      erp_memo_thread: { Args: { thread: string }; Returns: { id: string; subject: string; colleague: string; colleague_role: string }[] }
      erp_offer_bank: { Args: Record<never, never>; Returns: Json }
      erp_operational_metrics: { Args: Record<never, never>; Returns: Json }
      erp_prospect_portal_contact: { Args: { target: string }; Returns: Json }
      erp_public_interest: { Args: { kind: string; project: string; contact_name: string; contact_phone: string; message: string; inspection_date: string; inspection_time: string; actor: string }; Returns: string }
      erp_record_allocation_map: { Args: { target: string; plot_label: string; street_label: string; attachment: string }; Returns: Json }
      erp_register_portal_prospect: { Args: { payload: Json }; Returns: Json }
      erp_register_prospect: { Args: { payload: Json }; Returns: Json }
      erp_request_finance_client_access: { Args: { target_transaction: string; request_reason: string }; Returns: Json }
      erp_review_finance_client_access: { Args: { request_id: string; decision: string; remarks: string; duration_hours: number }; Returns: Json }
      erp_role: { Args: Record<never, never>; Returns: string }
      erp_sales_action: { Args: { target: string; command: string; payload: Json }; Returns: Json }
      erp_save_client_application_draft: { Args: { target: string; payload: Json }; Returns: Json }
      erp_save_application_draft: { Args: { target: string; payload: Json }; Returns: Json }
      erp_save_application_kyc: { Args: { target: string; command: string; payload: Json }; Returns: Json }
      erp_save_construction_milestone_template: { Args: { target_property_type: string; milestone_templates: Json }; Returns: undefined }
      erp_send_memo: { Args: { to_users: (string)[]; thread: string; title: string; message: string; attachments: (string)[] }; Returns: (string)[] }
      erp_set_offer_bank: { Args: { bank_name: string; account_name: string; account_number: string }; Returns: undefined }
      erp_set_payment_policy: { Args: { policy: string }; Returns: undefined }
      erp_set_supervisor: { Args: { advisor: string; manager: string }; Returns: undefined }
      erp_supervises: { Args: { advisor: string }; Returns: boolean }
      erp_update_construction_milestone: { Args: { target_milestone: string; next_progress: number; next_status: string; next_planned_start: string; next_planned_completion: string; next_actual_start: string; next_actual_completion: string; next_assigned_officer: string; next_remarks: string; change_reason: string; publish_to_client: boolean }; Returns: Json }
      erp_workspace_counts: { Args: Record<never, never>; Returns: Json }
      erp_workspace_notifications: { Args: Record<never, never>; Returns: { id: string; title: string; body: string; link: string; is_read: boolean; created_at: string }[] }
      next_reference_number: { Args: { prefix_arg: string }; Returns: string }
    }
    Enums: Record<never, never>
    CompositeTypes: Record<never, never>
  }
}
