
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "alert_incidents": {
                  Row: {
                    "detail": NonNullable<Json>,"id": string,"kind": string,"last_notified_at": string | null,"last_seen_at": string,"notified_count": number,"opened_at": string,"resolved_at": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "detail"?: NonNullable<Json>,"id"?: string,"kind": string,"last_notified_at"?: string | null,"last_seen_at"?: string,"notified_count"?: number,"opened_at"?: string,"resolved_at"?: string | null,"tenant_id": string
                  }
                  Update: {
                    "detail"?: NonNullable<Json>,"id"?: string,"kind"?: string,"last_notified_at"?: string | null,"last_seen_at"?: string,"notified_count"?: number,"opened_at"?: string,"resolved_at"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_incidents_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"announcements": {
                  Row: {
                    "active": boolean,"body": string | null,"created_at": string,"created_by": string | null,"expires_at": string | null,"id": string,"level": string,"tenant_id": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"body"?: string | null,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"level"?: string,"tenant_id"?: string | null,"title": string
                  }
                  Update: {
                    "active"?: boolean,"body"?: string | null,"created_at"?: string,"created_by"?: string | null,"expires_at"?: string | null,"id"?: string,"level"?: string,"tenant_id"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_email": string | null,"actor_id": string | null,"created_at": string,"details": NonNullable<Json>,"id": string,"ip_hash": string | null,"tenant_id": string | null,"tenant_slug": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_email"?: string | null,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: string,"ip_hash"?: string | null,"tenant_id"?: string | null,"tenant_slug"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_email"?: string | null,"actor_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"id"?: string,"ip_hash"?: string | null,"tenant_id"?: string | null,"tenant_slug"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"billing_payments": {
                  Row: {
                    "amount_cents": number,"created_at": string,"due_date": string,"id": string,"kind": string,"method": string | null,"note": string | null,"paid_at": string | null,"recorded_by": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_cents": number,"created_at"?: string,"due_date": string,"id"?: string,"kind"?: string,"method"?: string | null,"note"?: string | null,"paid_at"?: string | null,"recorded_by"?: string | null,"tenant_id": string
                  }
                  Update: {
                    "amount_cents"?: number,"created_at"?: string,"due_date"?: string,"id"?: string,"kind"?: string,"method"?: string | null,"note"?: string | null,"paid_at"?: string | null,"recorded_by"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_payments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"blocked_clients": {
                  Row: {
                    "created_at": string,"created_by": string | null,"ip_hash": string,"reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"ip_hash": string,"reason"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"ip_hash"?: string,"reason"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"categories": {
                  Row: {
                    "created_at": string,"id": string,"image_url": string | null,"is_active": boolean,"name": NonNullable<Json>,"sort_order": number,"tenant_id": string,"upsell_mode": string,"visual": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"name": NonNullable<Json>,"sort_order"?: number,"tenant_id": string,"upsell_mode"?: string,"visual"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"image_url"?: string | null,"is_active"?: boolean,"name"?: NonNullable<Json>,"sort_order"?: number,"tenant_id"?: string,"upsell_mode"?: string,"visual"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"contracts": {
                  Row: {
                    "client_name": string,"created_at": string,"created_by": string | null,"data": NonNullable<Json>,"document": NonNullable<Json>,"end_reason": string | null,"ended_on": string | null,"id": string,"number": string,"sent_at": string | null,"signed_file": string | null,"signed_on": string | null,"status": string,"tenant_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_name": string,"created_at"?: string,"created_by"?: string | null,"data": NonNullable<Json>,"document": NonNullable<Json>,"end_reason"?: string | null,"ended_on"?: string | null,"id"?: string,"number"?: string,"sent_at"?: string | null,"signed_file"?: string | null,"signed_on"?: string | null,"status"?: string,"tenant_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "client_name"?: string,"created_at"?: string,"created_by"?: string | null,"data"?: NonNullable<Json>,"document"?: NonNullable<Json>,"end_reason"?: string | null,"ended_on"?: string | null,"id"?: string,"number"?: string,"sent_at"?: string | null,"signed_file"?: string | null,"signed_on"?: string | null,"status"?: string,"tenant_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contracts_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"demo_requests": {
                  Row: {
                    "city": string | null,"consent_at": string,"created_at": string,"current_method": string | null,"email": string | null,"id": string,"ip_hash": string | null,"message": string | null,"name": string,"operator_note": string | null,"phone": string | null,"snack_name": string,"source": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "city"?: string | null,"consent_at": string,"created_at"?: string,"current_method"?: string | null,"email"?: string | null,"id"?: string,"ip_hash"?: string | null,"message"?: string | null,"name": string,"operator_note"?: string | null,"phone"?: string | null,"snack_name": string,"source"?: string | null,"status"?: string
                  }
                  Update: {
                    "city"?: string | null,"consent_at"?: string,"created_at"?: string,"current_method"?: string | null,"email"?: string | null,"id"?: string,"ip_hash"?: string | null,"message"?: string | null,"name"?: string,"operator_note"?: string | null,"phone"?: string | null,"snack_name"?: string,"source"?: string | null,"status"?: string
                  }
                  Relationships: [
                    
                  ]
                },"domain_checks": {
                  Row: {
                    "at": string,"detail": string | null,"domain_id": string,"id": number,"ok": boolean,"routing_state": string,"tenant_id": string,"txt_state": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"detail"?: string | null,"domain_id": string,"id"?: never,"ok": boolean,"routing_state": string,"tenant_id": string,"txt_state": string
                  }
                  Update: {
                    "at"?: string,"detail"?: string | null,"domain_id"?: string,"id"?: never,"ok"?: boolean,"routing_state"?: string,"tenant_id"?: string,"txt_state"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "domain_checks_domain_id_fkey"
      columns: ["domain_id"]
isOneToOne: false
      referencedRelation: "tenant_domains"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "domain_checks_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"email_outbox": {
                  Row: {
                    "attempts": number,"created_at": string,"dedupe_key": string | null,"id": string,"kind": string,"last_error": string | null,"locale": string,"next_attempt_at": string,"payload": NonNullable<Json>,"preview": string | null,"provider_id": string | null,"recipient": string,"sent_at": string | null,"status": string,"subject": string,"tenant_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"dedupe_key"?: string | null,"id"?: string,"kind": string,"last_error"?: string | null,"locale"?: string,"next_attempt_at"?: string,"payload"?: NonNullable<Json>,"preview"?: string | null,"provider_id"?: string | null,"recipient": string,"sent_at"?: string | null,"status"?: string,"subject": string,"tenant_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"dedupe_key"?: string | null,"id"?: string,"kind"?: string,"last_error"?: string | null,"locale"?: string,"next_attempt_at"?: string,"payload"?: NonNullable<Json>,"preview"?: string | null,"provider_id"?: string | null,"recipient"?: string,"sent_at"?: string | null,"status"?: string,"subject"?: string,"tenant_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_outbox_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"email_suppressions": {
                  Row: {
                    "created_at": string,"email": string,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email": string,"reason": string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string,"reason"?: string
                  }
                  Relationships: [
                    
                  ]
                },"menu_imports": {
                  Row: {
                    "actor_email": string | null,"actor_id": string | null,"categories": number,"created_at": string,"file_bytes": number | null,"file_name": string | null,"groups": number,"id": string,"mode": string,"options": number,"products": number,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_email"?: string | null,"actor_id"?: string | null,"categories"?: number,"created_at"?: string,"file_bytes"?: number | null,"file_name"?: string | null,"groups"?: number,"id"?: string,"mode": string,"options"?: number,"products"?: number,"tenant_id": string
                  }
                  Update: {
                    "actor_email"?: string | null,"actor_id"?: string | null,"categories"?: number,"created_at"?: string,"file_bytes"?: number | null,"file_name"?: string | null,"groups"?: number,"id"?: string,"mode"?: string,"options"?: number,"products"?: number,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "menu_imports_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_preferences": {
                  Row: {
                    "enabled": boolean,"kind": string,"tenant_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled": boolean,"kind": string,"tenant_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "enabled"?: boolean,"kind"?: string,"tenant_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_preferences_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"option_groups": {
                  Row: {
                    "allow_repeat": boolean,"created_at": string,"free_count": number,"id": string,"max_select": number,"min_select": number,"name": NonNullable<Json>,"sort_order": number,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_repeat"?: boolean,"created_at"?: string,"free_count"?: number,"id"?: string,"max_select"?: number,"min_select"?: number,"name": NonNullable<Json>,"sort_order"?: number,"tenant_id": string
                  }
                  Update: {
                    "allow_repeat"?: boolean,"created_at"?: string,"free_count"?: number,"id"?: string,"max_select"?: number,"min_select"?: number,"name"?: NonNullable<Json>,"sort_order"?: number,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "option_groups_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"options": {
                  Row: {
                    "group_id": string,"id": string,"image_url": string | null,"is_available": boolean,"is_default": boolean,"name": NonNullable<Json>,"origin": NonNullable<Json>,"price_cents": number,"sort_order": number,"tenant_id": string,"visual": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"id"?: string,"image_url"?: string | null,"is_available"?: boolean,"is_default"?: boolean,"name": NonNullable<Json>,"origin"?: NonNullable<Json>,"price_cents"?: number,"sort_order"?: number,"tenant_id": string,"visual"?: string | null
                  }
                  Update: {
                    "group_id"?: string,"id"?: string,"image_url"?: string | null,"is_available"?: boolean,"is_default"?: boolean,"name"?: NonNullable<Json>,"origin"?: NonNullable<Json>,"price_cents"?: number,"sort_order"?: number,"tenant_id"?: string,"visual"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "options_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "option_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "options_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"order_counters": {
                  Row: {
                    "business_date": string,"last_number": number,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "business_date": string,"last_number"?: number,"tenant_id": string
                  }
                  Update: {
                    "business_date"?: string,"last_number"?: number,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_counters_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"order_events": {
                  Row: {
                    "created_at": string,"id": string,"order_id": string,"tenant_id": string,"type": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"order_id": string,"tenant_id": string,"type": string,"user_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"order_id"?: string,"tenant_id"?: string,"type"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_events_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_events_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"order_items": {
                  Row: {
                    "id": string,"is_menu": boolean,"line_total_cents": number,"note": string | null,"order_id": string,"product_id": string | null,"product_name": NonNullable<Json>,"quantity": number,"removed": NonNullable<Json>,"selections": NonNullable<Json>,"tenant_id": string,"unit_price_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"is_menu"?: boolean,"line_total_cents": number,"note"?: string | null,"order_id": string,"product_id"?: string | null,"product_name": NonNullable<Json>,"quantity": number,"removed"?: NonNullable<Json>,"selections"?: NonNullable<Json>,"tenant_id": string,"unit_price_cents": number
                  }
                  Update: {
                    "id"?: string,"is_menu"?: boolean,"line_total_cents"?: number,"note"?: string | null,"order_id"?: string,"product_id"?: string | null,"product_name"?: NonNullable<Json>,"quantity"?: number,"removed"?: NonNullable<Json>,"selections"?: NonNullable<Json>,"tenant_id"?: string,"unit_price_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "order_items_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "order_items_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"orders": {
                  Row: {
                    "business_date": string,"cancelled_at": string | null,"cancelled_by": string | null,"client_ref": string | null,"completed_at": string | null,"created_at": string,"customer_name": string,"customer_phone": string | null,"dining_mode": string,"discount_cents": number,"estimated_ready_at": string | null,"id": string,"ip_hash": string | null,"is_preorder": boolean,"locale": string,"net_hash": string | null,"note": string | null,"number": number,"paid_at": string | null,"paid_cents": number | null,"payment_account": string | null,"payment_intent_id": string | null,"payment_method": string,"payment_provider": string | null,"payment_status": string,"platform_fee_cents": number,"promo_code": string | null,"public_token": string,"ready_at": string | null,"scheduled_for": string | null,"status": string,"subtotal_cents": number,"table_label": string | null,"tenant_id": string,"total_cents": number
                  }
                  ComputedFields: never
                  Insert: {
                    "business_date": string,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"client_ref"?: string | null,"completed_at"?: string | null,"created_at"?: string,"customer_name": string,"customer_phone"?: string | null,"dining_mode": string,"discount_cents"?: number,"estimated_ready_at"?: string | null,"id"?: string,"ip_hash"?: string | null,"is_preorder"?: boolean,"locale"?: string,"net_hash"?: string | null,"note"?: string | null,"number": number,"paid_at"?: string | null,"paid_cents"?: number | null,"payment_account"?: string | null,"payment_intent_id"?: string | null,"payment_method": string,"payment_provider"?: string | null,"payment_status"?: string,"platform_fee_cents"?: number,"promo_code"?: string | null,"public_token"?: string,"ready_at"?: string | null,"scheduled_for"?: string | null,"status"?: string,"subtotal_cents": number,"table_label"?: string | null,"tenant_id": string,"total_cents": number
                  }
                  Update: {
                    "business_date"?: string,"cancelled_at"?: string | null,"cancelled_by"?: string | null,"client_ref"?: string | null,"completed_at"?: string | null,"created_at"?: string,"customer_name"?: string,"customer_phone"?: string | null,"dining_mode"?: string,"discount_cents"?: number,"estimated_ready_at"?: string | null,"id"?: string,"ip_hash"?: string | null,"is_preorder"?: boolean,"locale"?: string,"net_hash"?: string | null,"note"?: string | null,"number"?: number,"paid_at"?: string | null,"paid_cents"?: number | null,"payment_account"?: string | null,"payment_intent_id"?: string | null,"payment_method"?: string,"payment_provider"?: string | null,"payment_status"?: string,"platform_fee_cents"?: number,"promo_code"?: string | null,"public_token"?: string,"ready_at"?: string | null,"scheduled_for"?: string | null,"status"?: string,"subtotal_cents"?: number,"table_label"?: string | null,"tenant_id"?: string,"total_cents"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "orders_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "created_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_company": {
                  Row: {
                    "data": NonNullable<Json>,"id": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "data"?: NonNullable<Json>,"id"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "data"?: NonNullable<Json>,"id"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"platform_settings": {
                  Row: {
                    "id": boolean,"ordering_paused": boolean,"pause_message": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: boolean,"ordering_paused"?: boolean,"pause_message"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "id"?: boolean,"ordering_paused"?: boolean,"pause_message"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"print_jobs": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"order_id": string,"printed_at": string | null,"status": string,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"order_id": string,"printed_at"?: string | null,"status"?: string,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"order_id"?: string,"printed_at"?: string | null,"status"?: string,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "print_jobs_order_id_fkey"
      columns: ["order_id"]
isOneToOne: false
      referencedRelation: "orders"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "print_jobs_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"printers": {
                  Row: {
                    "created_at": string,"device_key": string,"id": string,"label": string,"last_seen_at": string | null,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"device_key"?: string,"id"?: string,"label": string,"last_seen_at"?: string | null,"tenant_id": string
                  }
                  Update: {
                    "created_at"?: string,"device_key"?: string,"id"?: string,"label"?: string,"last_seen_at"?: string | null,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "printers_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"product_option_groups": {
                  Row: {
                    "allow_repeat": boolean | null,"free_count": number | null,"group_id": string,"max_select": number | null,"menu_only": boolean,"min_select": number | null,"product_id": string,"sort_order": number,"tenant_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_repeat"?: boolean | null,"free_count"?: number | null,"group_id": string,"max_select"?: number | null,"menu_only"?: boolean,"min_select"?: number | null,"product_id": string,"sort_order"?: number,"tenant_id": string
                  }
                  Update: {
                    "allow_repeat"?: boolean | null,"free_count"?: number | null,"group_id"?: string,"max_select"?: number | null,"menu_only"?: boolean,"min_select"?: number | null,"product_id"?: string,"sort_order"?: number,"tenant_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "product_option_groups_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "option_groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_option_groups_product_id_fkey"
      columns: ["product_id"]
isOneToOne: false
      referencedRelation: "products"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "product_option_groups_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"products": {
                  Row: {
                    "allergens": (string)[],"allergens_declared": boolean,"category_id": string,"created_at": string,"description": NonNullable<Json>,"id": string,"image_url": string | null,"ingredients": NonNullable<Json>,"is_available": boolean,"is_featured": boolean,"menu_extra_cents": number | null,"name": NonNullable<Json>,"origin": NonNullable<Json>,"price_cents": number,"sort_order": number,"tenant_id": string,"updated_at": string,"visual": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allergens"?: (string)[],"allergens_declared"?: boolean,"category_id": string,"created_at"?: string,"description"?: NonNullable<Json>,"id"?: string,"image_url"?: string | null,"ingredients"?: NonNullable<Json>,"is_available"?: boolean,"is_featured"?: boolean,"menu_extra_cents"?: number | null,"name": NonNullable<Json>,"origin"?: NonNullable<Json>,"price_cents": number,"sort_order"?: number,"tenant_id": string,"updated_at"?: string,"visual"?: string | null
                  }
                  Update: {
                    "allergens"?: (string)[],"allergens_declared"?: boolean,"category_id"?: string,"created_at"?: string,"description"?: NonNullable<Json>,"id"?: string,"image_url"?: string | null,"ingredients"?: NonNullable<Json>,"is_available"?: boolean,"is_featured"?: boolean,"menu_extra_cents"?: number | null,"name"?: NonNullable<Json>,"origin"?: NonNullable<Json>,"price_cents"?: number,"sort_order"?: number,"tenant_id"?: string,"updated_at"?: string,"visual"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "products_category_id_fkey"
      columns: ["category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "products_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"promo_codes": {
                  Row: {
                    "active": boolean,"code": string,"created_at": string,"ends_on": string | null,"id": string,"kind": string,"max_uses": number | null,"min_order_cents": number,"starts_on": string | null,"tenant_id": string,"uses_count": number,"value": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"code": string,"created_at"?: string,"ends_on"?: string | null,"id"?: string,"kind": string,"max_uses"?: number | null,"min_order_cents"?: number,"starts_on"?: string | null,"tenant_id": string,"uses_count"?: number,"value": number
                  }
                  Update: {
                    "active"?: boolean,"code"?: string,"created_at"?: string,"ends_on"?: string | null,"id"?: string,"kind"?: string,"max_uses"?: number | null,"min_order_cents"?: number,"starts_on"?: string | null,"tenant_id"?: string,"uses_count"?: number,"value"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "promo_codes_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"rate_limits": {
                  Row: {
                    "hits": number,"key": string,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "hits"?: number,"key": string,"window_start": string
                  }
                  Update: {
                    "hits"?: number,"key"?: string,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"support_messages": {
                  Row: {
                    "author_email": string | null,"author_role": string,"body": string,"created_at": string,"id": string,"ticket_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_email"?: string | null,"author_role": string,"body": string,"created_at"?: string,"id"?: string,"ticket_id": string
                  }
                  Update: {
                    "author_email"?: string | null,"author_role"?: string,"body"?: string,"created_at"?: string,"id"?: string,"ticket_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_messages_ticket_id_fkey"
      columns: ["ticket_id"]
isOneToOne: false
      referencedRelation: "support_tickets"
      referencedColumns: ["id"]
    }
                  ]
                },"support_tickets": {
                  Row: {
                    "category": string,"created_at": string,"created_by": string | null,"created_by_email": string | null,"id": string,"operator_unread": boolean,"priority": string,"status": string,"subject": string,"tenant_id": string,"tenant_unread": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"created_at"?: string,"created_by"?: string | null,"created_by_email"?: string | null,"id"?: string,"operator_unread"?: boolean,"priority"?: string,"status"?: string,"subject": string,"tenant_id": string,"tenant_unread"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"created_by"?: string | null,"created_by_email"?: string | null,"id"?: string,"operator_unread"?: boolean,"priority"?: string,"status"?: string,"subject"?: string,"tenant_id"?: string,"tenant_unread"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "support_tickets_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_billing": {
                  Row: {
                    "contract_end": string | null,"last_reminder_at": string | null,"marketing_monthly_cents": number,"monthly_cents": number,"next_billing_at": string | null,"note": string | null,"plan": string | null,"setup_cents": number,"started_at": string | null,"status": string,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_end"?: string | null,"last_reminder_at"?: string | null,"marketing_monthly_cents"?: number,"monthly_cents"?: number,"next_billing_at"?: string | null,"note"?: string | null,"plan"?: string | null,"setup_cents"?: number,"started_at"?: string | null,"status"?: string,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "contract_end"?: string | null,"last_reminder_at"?: string | null,"marketing_monthly_cents"?: number,"monthly_cents"?: number,"next_billing_at"?: string | null,"note"?: string | null,"plan"?: string | null,"setup_cents"?: number,"started_at"?: string | null,"status"?: string,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_billing_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_domains": {
                  Row: {
                    "apple_pay_error": string | null,"apple_pay_state": string,"created_at": string,"domain": string,"hosting_error": string | null,"hosting_state": string,"id": string,"is_primary": boolean,"kind": string,"last_checked_at": string | null,"last_error": string | null,"status": string,"tenant_id": string,"updated_at": string,"verification_token": string,"verified_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "apple_pay_error"?: string | null,"apple_pay_state"?: string,"created_at"?: string,"domain": string,"hosting_error"?: string | null,"hosting_state"?: string,"id"?: string,"is_primary"?: boolean,"kind": string,"last_checked_at"?: string | null,"last_error"?: string | null,"status"?: string,"tenant_id": string,"updated_at"?: string,"verification_token"?: string,"verified_at"?: string | null
                  }
                  Update: {
                    "apple_pay_error"?: string | null,"apple_pay_state"?: string,"created_at"?: string,"domain"?: string,"hosting_error"?: string | null,"hosting_state"?: string,"id"?: string,"is_primary"?: boolean,"kind"?: string,"last_checked_at"?: string | null,"last_error"?: string | null,"status"?: string,"tenant_id"?: string,"updated_at"?: string,"verification_token"?: string,"verified_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_domains_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_legal": {
                  Row: {
                    "allergens_confirmed_at": string | null,"cgv_custom": NonNullable<Json>,"company_name": string,"contact_email": string,"head_office_address": string,"host_details": string,"host_name": string,"legal_form": string,"mediator_address": string,"mediator_name": string,"mediator_website": string,"phone": string,"privacy_email": string,"publication_director": string,"review_confirmed_at": string | null,"siret": string,"tenant_id": string,"updated_at": string,"updated_by": string | null,"vat_number": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allergens_confirmed_at"?: string | null,"cgv_custom"?: NonNullable<Json>,"company_name"?: string,"contact_email"?: string,"head_office_address"?: string,"host_details"?: string,"host_name"?: string,"legal_form"?: string,"mediator_address"?: string,"mediator_name"?: string,"mediator_website"?: string,"phone"?: string,"privacy_email"?: string,"publication_director"?: string,"review_confirmed_at"?: string | null,"siret"?: string,"tenant_id": string,"updated_at"?: string,"updated_by"?: string | null,"vat_number"?: string
                  }
                  Update: {
                    "allergens_confirmed_at"?: string | null,"cgv_custom"?: NonNullable<Json>,"company_name"?: string,"contact_email"?: string,"head_office_address"?: string,"host_details"?: string,"host_name"?: string,"legal_form"?: string,"mediator_address"?: string,"mediator_name"?: string,"mediator_website"?: string,"phone"?: string,"privacy_email"?: string,"publication_director"?: string,"review_confirmed_at"?: string | null,"siret"?: string,"tenant_id"?: string,"updated_at"?: string,"updated_by"?: string | null,"vat_number"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_legal_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_members": {
                  Row: {
                    "created_at": string,"role": string,"tenant_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role": string,"tenant_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: string,"tenant_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_members_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_notification_settings": {
                  Row: {
                    "contact_email": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contact_email"?: string | null,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "contact_email"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_notification_settings_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_onboarding": {
                  Row: {
                    "completed_steps": (string)[],"created_at": string,"created_by": string | null,"current_step": string,"invitation_count": number,"invited_at": string | null,"manager_email": string | null,"menu_template": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_steps"?: (string)[],"created_at"?: string,"created_by"?: string | null,"current_step"?: string,"invitation_count"?: number,"invited_at"?: string | null,"manager_email"?: string | null,"menu_template"?: string | null,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "completed_steps"?: (string)[],"created_at"?: string,"created_by"?: string | null,"current_step"?: string,"invitation_count"?: number,"invited_at"?: string | null,"manager_email"?: string | null,"menu_template"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_onboarding_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_payments": {
                  Row: {
                    "charges_enabled": boolean,"platform_fee_bps": number,"platform_fee_fixed_cents": number,"stripe_account_id": string | null,"tenant_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "charges_enabled"?: boolean,"platform_fee_bps"?: number,"platform_fee_fixed_cents"?: number,"stripe_account_id"?: string | null,"tenant_id": string,"updated_at"?: string
                  }
                  Update: {
                    "charges_enabled"?: boolean,"platform_fee_bps"?: number,"platform_fee_fixed_cents"?: number,"stripe_account_id"?: string | null,"tenant_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_payments_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: true
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenant_status_history": {
                  Row: {
                    "actor_email": string | null,"actor_id": string | null,"created_at": string,"forced": boolean,"from_status": string | null,"id": string,"reason": string | null,"tenant_id": string,"to_status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_email"?: string | null,"actor_id"?: string | null,"created_at"?: string,"forced"?: boolean,"from_status"?: string | null,"id"?: string,"reason"?: string | null,"tenant_id": string,"to_status": string
                  }
                  Update: {
                    "actor_email"?: string | null,"actor_id"?: string | null,"created_at"?: string,"forced"?: boolean,"from_status"?: string | null,"id"?: string,"reason"?: string | null,"tenant_id"?: string,"to_status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tenant_status_history_tenant_id_fkey"
      columns: ["tenant_id"]
isOneToOne: false
      referencedRelation: "tenants"
      referencedColumns: ["id"]
    }
                  ]
                },"tenants": {
                  Row: {
                    "accept_dine_in": boolean,"accept_takeaway": boolean,"address": string | null,"alert_orange_minutes": number,"alert_red_minutes": number,"closures": NonNullable<Json>,"content": NonNullable<Json>,"counter_expiry_minutes": number,"created_at": string,"customer_cancel_window_minutes": number,"default_locale": string,"delivery_links": NonNullable<Json>,"extra_minutes_per_order": number,"id": string,"instagram": string | null,"is_demo": boolean,"maps_url": string | null,"mfa_policy": string,"min_order_cents": number,"name": string,"opening_hours": NonNullable<Json>,"ordering_enabled": boolean,"pause_message": Json | null,"pay_counter_enabled": boolean,"pay_online_enabled": boolean,"phone": string | null,"preorder_counter_allowed": boolean,"preorder_enabled": boolean,"prep_minutes": number,"rush_extra_minutes": number,"schedule_capacity": number,"schedule_enabled": boolean,"schedule_min_lead_minutes": number,"schedule_release_minutes": number,"schedule_slot_minutes": number,"service_last_seen_at": string | null,"slug": string,"status": string,"status_changed_at": string,"status_reason": string | null,"table_count": number,"table_mode": string,"theme": NonNullable<Json>,"theme_template": string,"timezone": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accept_dine_in"?: boolean,"accept_takeaway"?: boolean,"address"?: string | null,"alert_orange_minutes"?: number,"alert_red_minutes"?: number,"closures"?: NonNullable<Json>,"content"?: NonNullable<Json>,"counter_expiry_minutes"?: number,"created_at"?: string,"customer_cancel_window_minutes"?: number,"default_locale"?: string,"delivery_links"?: NonNullable<Json>,"extra_minutes_per_order"?: number,"id"?: string,"instagram"?: string | null,"is_demo"?: boolean,"maps_url"?: string | null,"mfa_policy"?: string,"min_order_cents"?: number,"name": string,"opening_hours"?: NonNullable<Json>,"ordering_enabled"?: boolean,"pause_message"?: Json | null,"pay_counter_enabled"?: boolean,"pay_online_enabled"?: boolean,"phone"?: string | null,"preorder_counter_allowed"?: boolean,"preorder_enabled"?: boolean,"prep_minutes"?: number,"rush_extra_minutes"?: number,"schedule_capacity"?: number,"schedule_enabled"?: boolean,"schedule_min_lead_minutes"?: number,"schedule_release_minutes"?: number,"schedule_slot_minutes"?: number,"service_last_seen_at"?: string | null,"slug": string,"status"?: string,"status_changed_at"?: string,"status_reason"?: string | null,"table_count"?: number,"table_mode"?: string,"theme"?: NonNullable<Json>,"theme_template"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Update: {
                    "accept_dine_in"?: boolean,"accept_takeaway"?: boolean,"address"?: string | null,"alert_orange_minutes"?: number,"alert_red_minutes"?: number,"closures"?: NonNullable<Json>,"content"?: NonNullable<Json>,"counter_expiry_minutes"?: number,"created_at"?: string,"customer_cancel_window_minutes"?: number,"default_locale"?: string,"delivery_links"?: NonNullable<Json>,"extra_minutes_per_order"?: number,"id"?: string,"instagram"?: string | null,"is_demo"?: boolean,"maps_url"?: string | null,"mfa_policy"?: string,"min_order_cents"?: number,"name"?: string,"opening_hours"?: NonNullable<Json>,"ordering_enabled"?: boolean,"pause_message"?: Json | null,"pay_counter_enabled"?: boolean,"pay_online_enabled"?: boolean,"phone"?: string | null,"preorder_counter_allowed"?: boolean,"preorder_enabled"?: boolean,"prep_minutes"?: number,"rush_extra_minutes"?: number,"schedule_capacity"?: number,"schedule_enabled"?: boolean,"schedule_min_lead_minutes"?: number,"schedule_release_minutes"?: number,"schedule_slot_minutes"?: number,"service_last_seen_at"?: string | null,"slug"?: string,"status"?: string,"status_changed_at"?: string,"status_reason"?: string | null,"table_count"?: number,"table_mode"?: string,"theme"?: NonNullable<Json>,"theme_template"?: string,"timezone"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "anonymize_old_orders":
{ Args: { "p_days": number }; Returns: number
                           },
"can_read_tenant":
{ Args: { "tid": string }; Returns: boolean
                           },
"claim_email_outbox":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,
"created_at": string,
"dedupe_key": string | null,
"id": string,
"kind": string,
"last_error": string | null,
"locale": string,
"next_attempt_at": string,
"payload": NonNullable<Json>,
"preview": string | null,
"provider_id": string | null,
"recipient": string,
"sent_at": string | null,
"status": string,
"subject": string,
"tenant_id": string | null,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "email_outbox"
        isOneToOne: false
        isSetofReturn: true
      } },
"create_order":
{ Args: { "p_business_date": string,"p_items": Json,"p_order": Json,"p_tenant": string }; Returns: {
              "order_id": string,"order_number": number,"token": string
            }[]
                           },
"create_order_flow":
{ Args: { "p_business_date": string,"p_capacity": number,"p_items": Json,"p_order": Json,"p_scheduled_for": string,"p_table": string,"p_tenant": string }; Returns: {
              "order_id": string,"order_number": number,"token": string
            }[]
                           },
"import_menu_catalog":
{ Args: { "p_payload": Json,"p_replace"?: boolean,"p_tenant": string }; Returns: Json
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_tenant_member":
{ Args: { "tid": string }; Returns: boolean
                           },
"mark_order_paid":
{ Args: { "p_intent": string,"p_order": string,"p_paid_cents": number }; Returns: boolean
                           },
"platform_tenant_activity":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "commission_cents": number,"last_order_at": string,"tenant_id": string
            }[]
                           },
"primary_domain":
{ Args: { "p_slug": string }; Returns: string
                           },
"rate_limit_peek":
{ Args: { "p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: {
              "allowed": boolean,"current_hits": number,"retry_after_seconds": number
            }[]
                           },
"rate_limit_reset":
{ Args: { "p_key": string }; Returns: undefined
                           },
"rate_limit_take":
{ Args: { "p_cost"?: number,"p_key": string,"p_limit": number,"p_window_seconds": number }; Returns: {
              "allowed": boolean,"current_hits": number,"retry_after_seconds": number
            }[]
                           },
"resolve_host":
{ Args: { "p_host": string,"p_root"?: string }; Returns: {
              "default_locale": string,"kind": string,"slug": string,"status": string
            }[]
                           },
"security_housekeeping":
{ Args: { "p_audit_days"?: number }; Returns: {
              "audit_deleted": number,"rate_limits_deleted": number
            }[]
                           },
"stats_breakdown":
{ Args: { "p_from": string,"p_tenant": string,"p_to": string }; Returns: {
              "dining_mode": string,"orders": number,"payment_method": string,"revenue": number
            }[]
                           },
"stats_daily":
{ Args: { "p_from": string,"p_tenant": string,"p_to": string }; Returns: {
              "day": string,"orders": number,"revenue": number
            }[]
                           },
"stats_hourly":
{ Args: { "p_from": string,"p_tenant": string,"p_to": string,"p_tz": string }; Returns: {
              "hour": number,"orders": number,"revenue": number
            }[]
                           },
"stats_top_products":
{ Args: { "p_from": string,"p_limit"?: number,"p_tenant": string,"p_to": string }; Returns: {
              "name": Json,"quantity": number,"revenue": number
            }[]
                           },
"tenant_is_live":
{ Args: { "tid": string }; Returns: boolean
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
