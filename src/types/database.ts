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
    PostgrestVersion: "17.1";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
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
  public: {
    Tables: {
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          after: Json | null;
          before: Json | null;
          correlation_id: string | null;
          created_at: string;
          entity_id: string | null;
          entity_type: string;
          id: number;
          reason: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          correlation_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type: string;
          id?: never;
          reason?: string | null;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          after?: Json | null;
          before?: Json | null;
          correlation_id?: string | null;
          created_at?: string;
          entity_id?: string | null;
          entity_type?: string;
          id?: never;
          reason?: string | null;
        };
        Relationships: [];
      };
      brands: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          preset_discount_percent: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          preset_discount_percent?: number | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          preset_discount_percent?: number | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      categories: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          parent_id: string | null;
          preset_discount_percent: number | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          parent_id?: string | null;
          preset_discount_percent?: number | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          parent_id?: string | null;
          preset_discount_percent?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      customers: {
        Row: {
          created_at: string;
          created_by: string;
          email: string | null;
          external_customer_id: string | null;
          gstin: string | null;
          id: string;
          location_id: string;
          member_code: string | null;
          name: string;
          phone: string | null;
          source: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          email?: string | null;
          external_customer_id?: string | null;
          gstin?: string | null;
          id?: string;
          location_id: string;
          member_code?: string | null;
          name: string;
          phone?: string | null;
          source?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          email?: string | null;
          external_customer_id?: string | null;
          gstin?: string | null;
          id?: string;
          location_id?: string;
          member_code?: string | null;
          name?: string;
          phone?: string | null;
          source?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customers_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customers_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
        ];
      };
      external_product_mappings: {
        Row: {
          created_at: string;
          external_barcode: string | null;
          external_product_id: string;
          external_variant_id: string;
          id: string;
          last_synced_at: string | null;
          last_synced_stock: number | null;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          external_barcode?: string | null;
          external_product_id: string;
          external_variant_id: string;
          id?: string;
          last_synced_at?: string | null;
          last_synced_stock?: number | null;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          external_barcode?: string | null;
          external_product_id?: string;
          external_variant_id?: string;
          id?: string;
          last_synced_at?: string | null;
          last_synced_stock?: number | null;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "external_product_mappings_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: true;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      goods_receipt_items: {
        Row: {
          accepted_qty: number;
          batch_id: string | null;
          created_at: string;
          damaged_qty: number;
          discount: number | null;
          grn_id: string;
          id: string;
          inspected_at: string | null;
          inspected_by: string | null;
          landed_cost_share: number | null;
          ordered_qty: number;
          po_item_id: string | null;
          quality_notes: string | null;
          quality_status: string;
          rejected_qty: number;
          scheme_qty: number | null;
          scheme_type: string | null;
          scheme_value: number | null;
          selling_price: number | null;
          tax_rate: number | null;
          unit_cost: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_qty?: number;
          batch_id?: string | null;
          created_at?: string;
          damaged_qty?: number;
          discount?: number | null;
          grn_id: string;
          id?: string;
          inspected_at?: string | null;
          inspected_by?: string | null;
          landed_cost_share?: number | null;
          ordered_qty: number;
          po_item_id?: string | null;
          quality_notes?: string | null;
          quality_status?: string;
          rejected_qty?: number;
          scheme_qty?: number | null;
          scheme_type?: string | null;
          scheme_value?: number | null;
          selling_price?: number | null;
          tax_rate?: number | null;
          unit_cost: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          accepted_qty?: number;
          batch_id?: string | null;
          created_at?: string;
          damaged_qty?: number;
          discount?: number | null;
          grn_id?: string;
          id?: string;
          inspected_at?: string | null;
          inspected_by?: string | null;
          landed_cost_share?: number | null;
          ordered_qty?: number;
          po_item_id?: string | null;
          quality_notes?: string | null;
          quality_status?: string;
          rejected_qty?: number;
          scheme_qty?: number | null;
          scheme_type?: string | null;
          scheme_value?: number | null;
          selling_price?: number | null;
          tax_rate?: number | null;
          unit_cost?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "goods_receipt_items_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipt_items_grn_id_fkey";
            columns: ["grn_id"];
            isOneToOne: false;
            referencedRelation: "goods_receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipt_items_inspected_by_fkey";
            columns: ["inspected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipt_items_po_item_id_fkey";
            columns: ["po_item_id"];
            isOneToOne: false;
            referencedRelation: "purchase_order_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipt_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      goods_receipts: {
        Row: {
          cancelled_at: string | null;
          cancelled_by: string | null;
          cancelled_reason: string | null;
          created_at: string;
          duty_cost: number | null;
          freight_cost: number | null;
          grn_no: string;
          id: string;
          landed_cost_method: string;
          location_id: string;
          notes: string | null;
          other_charges: number | null;
          po_id: string | null;
          posted_at: string | null;
          posted_by: string | null;
          receipt_date: string;
          source: string;
          status: Database["public"]["Enums"]["grn_status"];
          supplier_id: string;
          supplier_invoice_date: string | null;
          supplier_invoice_no: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          created_at?: string;
          duty_cost?: number | null;
          freight_cost?: number | null;
          grn_no: string;
          id?: string;
          landed_cost_method?: string;
          location_id: string;
          notes?: string | null;
          other_charges?: number | null;
          po_id?: string | null;
          posted_at?: string | null;
          posted_by?: string | null;
          receipt_date?: string;
          source?: string;
          status?: Database["public"]["Enums"]["grn_status"];
          supplier_id: string;
          supplier_invoice_date?: string | null;
          supplier_invoice_no?: string | null;
          updated_at?: string;
        };
        Update: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          created_at?: string;
          duty_cost?: number | null;
          freight_cost?: number | null;
          grn_no?: string;
          id?: string;
          landed_cost_method?: string;
          location_id?: string;
          notes?: string | null;
          other_charges?: number | null;
          po_id?: string | null;
          posted_at?: string | null;
          posted_by?: string | null;
          receipt_date?: string;
          source?: string;
          status?: Database["public"]["Enums"]["grn_status"];
          supplier_id?: string;
          supplier_invoice_date?: string | null;
          supplier_invoice_no?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "goods_receipts_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipts_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipts_po_id_fkey";
            columns: ["po_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipts_posted_by_fkey";
            columns: ["posted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "goods_receipts_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_balances: {
        Row: {
          avg_unit_cost: number;
          batch_id: string | null;
          bin_id: string | null;
          classification: string;
          created_at: string;
          id: string;
          location_id: string;
          on_hand_qty: number;
          reserved_qty: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          avg_unit_cost?: number;
          batch_id?: string | null;
          bin_id?: string | null;
          classification?: string;
          created_at?: string;
          id?: string;
          location_id: string;
          on_hand_qty?: number;
          reserved_qty?: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          avg_unit_cost?: number;
          batch_id?: string | null;
          bin_id?: string | null;
          classification?: string;
          created_at?: string;
          id?: string;
          location_id?: string;
          on_hand_qty?: number;
          reserved_qty?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_balances_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_balances_bin_id_fkey";
            columns: ["bin_id"];
            isOneToOne: false;
            referencedRelation: "storage_bins";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_balances_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_balances_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_movements: {
        Row: {
          actor_id: string | null;
          batch_id: string | null;
          bin_id: string | null;
          classification: string;
          created_at: string;
          destination_location_id: string | null;
          id: string;
          idempotency_key: string | null;
          location_id: string;
          movement_group_id: string;
          movement_type: string;
          reason: string | null;
          reference_id: string | null;
          reference_no: string | null;
          reference_type: string | null;
          reverses_movement_id: string | null;
          signed_qty: number;
          source_location_id: string | null;
          unit_cost: number | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          batch_id?: string | null;
          bin_id?: string | null;
          classification?: string;
          created_at?: string;
          destination_location_id?: string | null;
          id?: string;
          idempotency_key?: string | null;
          location_id: string;
          movement_group_id?: string;
          movement_type: string;
          reason?: string | null;
          reference_id?: string | null;
          reference_no?: string | null;
          reference_type?: string | null;
          reverses_movement_id?: string | null;
          signed_qty: number;
          source_location_id?: string | null;
          unit_cost?: number | null;
          variant_id: string;
        };
        Update: {
          actor_id?: string | null;
          batch_id?: string | null;
          bin_id?: string | null;
          classification?: string;
          created_at?: string;
          destination_location_id?: string | null;
          id?: string;
          idempotency_key?: string | null;
          location_id?: string;
          movement_group_id?: string;
          movement_type?: string;
          reason?: string | null;
          reference_id?: string | null;
          reference_no?: string | null;
          reference_type?: string | null;
          reverses_movement_id?: string | null;
          signed_qty?: number;
          source_location_id?: string | null;
          unit_cost?: number | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_movements_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_bin_id_fkey";
            columns: ["bin_id"];
            isOneToOne: false;
            referencedRelation: "storage_bins";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_destination_location_id_fkey";
            columns: ["destination_location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_reverses_movement_id_fkey";
            columns: ["reverses_movement_id"];
            isOneToOne: true;
            referencedRelation: "inventory_movements";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_source_location_id_fkey";
            columns: ["source_location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      locations: {
        Row: {
          address: string | null;
          code: string;
          created_at: string;
          id: string;
          inventory_frozen: boolean;
          is_active: boolean;
          is_system: boolean;
          name: string;
          online_fulfillment_enabled: boolean;
          pickup_enabled: boolean;
          type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          code: string;
          created_at?: string;
          id?: string;
          inventory_frozen?: boolean;
          is_active?: boolean;
          is_system?: boolean;
          name: string;
          online_fulfillment_enabled?: boolean;
          pickup_enabled?: boolean;
          type: string;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          code?: string;
          created_at?: string;
          id?: string;
          inventory_frozen?: boolean;
          is_active?: boolean;
          is_system?: boolean;
          name?: string;
          online_fulfillment_enabled?: boolean;
          pickup_enabled?: boolean;
          type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          body: string | null;
          created_at: string;
          dedupe_key: string;
          entity_id: string | null;
          entity_type: string | null;
          href: string | null;
          id: string;
          kind: string;
          read_at: string | null;
          title: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          dedupe_key: string;
          entity_id?: string | null;
          entity_type?: string | null;
          href?: string | null;
          id?: string;
          kind: string;
          read_at?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          dedupe_key?: string;
          entity_id?: string | null;
          entity_type?: string | null;
          href?: string | null;
          id?: string;
          kind?: string;
          read_at?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      online_pickup_fulfillments: {
        Row: {
          collected_amount: number;
          collected_method: string | null;
          created_at: string;
          external_order_id: string;
          handed_over_by: string | null;
          id: string;
          location_id: string;
          payment_status: string;
          reserved_by: string | null;
          shift_id: string | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          collected_amount?: number;
          collected_method?: string | null;
          created_at?: string;
          external_order_id: string;
          handed_over_by?: string | null;
          id?: string;
          location_id: string;
          payment_status?: string;
          reserved_by?: string | null;
          shift_id?: string | null;
          status: string;
          updated_at?: string;
        };
        Update: {
          collected_amount?: number;
          collected_method?: string | null;
          created_at?: string;
          external_order_id?: string;
          handed_over_by?: string | null;
          id?: string;
          location_id?: string;
          payment_status?: string;
          reserved_by?: string | null;
          shift_id?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "online_pickup_fulfillments_handed_over_by_fkey";
            columns: ["handed_over_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "online_pickup_fulfillments_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "online_pickup_fulfillments_reserved_by_fkey";
            columns: ["reserved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "online_pickup_fulfillments_shift_id_fkey";
            columns: ["shift_id"];
            isOneToOne: false;
            referencedRelation: "pos_shifts";
            referencedColumns: ["id"];
          },
        ];
      };
      permissions: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          id?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          id?: string;
        };
        Relationships: [];
      };
      pos_cash_movements: {
        Row: {
          amount: number;
          category: string | null;
          created_at: string;
          created_by: string;
          id: string;
          kind: string;
          location_id: string;
          reason: string;
          shift_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          category?: string | null;
          created_at?: string;
          created_by: string;
          id?: string;
          kind: string;
          location_id: string;
          reason: string;
          shift_id: string;
        };
        Update: {
          amount?: number;
          category?: string | null;
          created_at?: string;
          created_by?: string;
          id?: string;
          kind?: string;
          location_id?: string;
          reason?: string;
          shift_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pos_cash_movements_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pos_cash_movements_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pos_cash_movements_shift_id_fkey";
            columns: ["shift_id"];
            isOneToOne: false;
            referencedRelation: "pos_shifts";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_coupons: {
        Row: {
          code: string;
          created_at: string;
          description: string | null;
          discount_type: string;
          discount_value: number;
          ends_at: string | null;
          id: string;
          is_active: boolean;
          location_id: string | null;
          max_discount_amount: number | null;
          max_uses: number | null;
          min_bill_amount: number;
          starts_at: string | null;
          updated_at: string;
          used_count: number;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          description?: string | null;
          discount_type: string;
          discount_value: number;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          location_id?: string | null;
          max_discount_amount?: number | null;
          max_uses?: number | null;
          min_bill_amount?: number;
          starts_at?: string | null;
          updated_at?: string;
          used_count?: number;
        };
        Update: {
          code?: string;
          created_at?: string;
          description?: string | null;
          discount_type?: string;
          discount_value?: number;
          ends_at?: string | null;
          id?: string;
          is_active?: boolean;
          location_id?: string | null;
          max_discount_amount?: number | null;
          max_uses?: number | null;
          min_bill_amount?: number;
          starts_at?: string | null;
          updated_at?: string;
          used_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "pos_coupons_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_sales_associates: {
        Row: {
          badge_code: string | null;
          created_at: string;
          id: string;
          is_active: boolean;
          location_id: string;
          name: string;
          pin_hash: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          badge_code?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location_id: string;
          name: string;
          pin_hash?: string | null;
          updated_at?: string;
        };
        Update: {
          badge_code?: string | null;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location_id?: string;
          name?: string;
          pin_hash?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pos_sales_associates_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_settings: {
        Row: {
          footer_note: string | null;
          gstin: string | null;
          location_id: string;
          phone: string | null;
          receipt_header: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          footer_note?: string | null;
          gstin?: string | null;
          location_id: string;
          phone?: string | null;
          receipt_header?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          footer_note?: string | null;
          gstin?: string | null;
          location_id?: string;
          phone?: string | null;
          receipt_header?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pos_settings_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: true;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pos_settings_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_shifts: {
        Row: {
          cash_difference: number | null;
          closed_at: string | null;
          closed_by: string | null;
          counted_cash: number | null;
          expected_cash: number | null;
          id: string;
          location_id: string;
          notes: string | null;
          opened_at: string;
          opened_by: string;
          opening_float: number;
          shift_no: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          cash_difference?: number | null;
          closed_at?: string | null;
          closed_by?: string | null;
          counted_cash?: number | null;
          expected_cash?: number | null;
          id?: string;
          location_id: string;
          notes?: string | null;
          opened_at?: string;
          opened_by: string;
          opening_float?: number;
          shift_no: string;
          status?: string;
        };
        Update: {
          cash_difference?: number | null;
          closed_at?: string | null;
          closed_by?: string | null;
          counted_cash?: number | null;
          expected_cash?: number | null;
          id?: string;
          location_id?: string;
          notes?: string | null;
          opened_at?: string;
          opened_by?: string;
          opening_float?: number;
          shift_no?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pos_shifts_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pos_shifts_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pos_shifts_opened_by_fkey";
            columns: ["opened_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_stations: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          is_active: boolean;
          location_id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          is_active?: boolean;
          location_id: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          is_active?: boolean;
          location_id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pos_stations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pos_stations_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
        ];
      };
      price_history: {
        Row: {
          created_at: string;
          effective_date: string;
          grn_id: string;
          id: string;
          landed_cost: number;
          supplier_id: string;
          unit_cost: number;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          effective_date: string;
          grn_id: string;
          id?: string;
          landed_cost: number;
          supplier_id: string;
          unit_cost: number;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          effective_date?: string;
          grn_id?: string;
          id?: string;
          landed_cost?: number;
          supplier_id?: string;
          unit_cost?: number;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "price_history_grn_id_fkey";
            columns: ["grn_id"];
            isOneToOne: false;
            referencedRelation: "goods_receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "price_history_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "price_history_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      product_barcodes: {
        Row: {
          barcode: string;
          created_at: string;
          id: string;
          kind: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          barcode: string;
          created_at?: string;
          id?: string;
          kind?: string;
          variant_id: string;
        };
        Update: {
          barcode?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_barcodes_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      product_batches: {
        Row: {
          batch_no: string | null;
          created_at: string;
          expiry_date: string | null;
          id: string;
          internal_no: string | null;
          manufactured_on: string | null;
          original_qty: number | null;
          received_at: string | null;
          selling_price: number | null;
          supplier_reference: string | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_no?: string | null;
          created_at?: string;
          expiry_date?: string | null;
          id?: string;
          internal_no?: string | null;
          manufactured_on?: string | null;
          original_qty?: number | null;
          received_at?: string | null;
          selling_price?: number | null;
          supplier_reference?: string | null;
          variant_id: string;
        };
        Update: {
          batch_no?: string | null;
          created_at?: string;
          expiry_date?: string | null;
          id?: string;
          internal_no?: string | null;
          manufactured_on?: string | null;
          original_qty?: number | null;
          received_at?: string | null;
          selling_price?: number | null;
          supplier_reference?: string | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_batches_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      product_variants: {
        Row: {
          created_at: string;
          default_cost: number | null;
          id: string;
          mrp: number | null;
          name: string;
          photo_path: string | null;
          preset_discount_percent: number | null;
          product_id: string;
          selling_price: number | null;
          shade: string | null;
          size: string | null;
          sku: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          default_cost?: number | null;
          id?: string;
          mrp?: number | null;
          name: string;
          photo_path?: string | null;
          preset_discount_percent?: number | null;
          product_id: string;
          selling_price?: number | null;
          shade?: string | null;
          size?: string | null;
          sku: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          default_cost?: number | null;
          id?: string;
          mrp?: number | null;
          name?: string;
          photo_path?: string | null;
          preset_discount_percent?: number | null;
          product_id?: string;
          selling_price?: number | null;
          shade?: string | null;
          size?: string | null;
          sku?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "product_variants_product_id_fkey";
            columns: ["product_id"];
            isOneToOne: false;
            referencedRelation: "products";
            referencedColumns: ["id"];
          },
        ];
      };
      products: {
        Row: {
          brand_id: string | null;
          category_id: string | null;
          created_at: string;
          default_cost: number | null;
          description: string | null;
          gst_rate: number;
          hsn_code: string | null;
          id: string;
          min_shelf_life_days: number | null;
          mrp: number | null;
          name: string;
          preset_discount_percent: number | null;
          selling_price: number | null;
          status: string;
          track_batches: boolean;
          track_expiry: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          brand_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          default_cost?: number | null;
          description?: string | null;
          gst_rate?: number;
          hsn_code?: string | null;
          id?: string;
          min_shelf_life_days?: number | null;
          mrp?: number | null;
          name: string;
          preset_discount_percent?: number | null;
          selling_price?: number | null;
          status?: string;
          track_batches?: boolean;
          track_expiry?: boolean;
          updated_at?: string;
        };
        Update: {
          brand_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          default_cost?: number | null;
          description?: string | null;
          gst_rate?: number;
          hsn_code?: string | null;
          id?: string;
          min_shelf_life_days?: number | null;
          mrp?: number | null;
          name?: string;
          preset_discount_percent?: number | null;
          selling_price?: number | null;
          status?: string;
          track_batches?: boolean;
          track_expiry?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "products_brand_id_fkey";
            columns: ["brand_id"];
            isOneToOne: false;
            referencedRelation: "brands";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "products_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          created_at: string;
          email: string | null;
          full_name: string | null;
          id: string;
          is_active: boolean;
          pos_kiosk: boolean;
          updated_at: string;
          username: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id: string;
          is_active?: boolean;
          pos_kiosk?: boolean;
          updated_at?: string;
          username: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          is_active?: boolean;
          pos_kiosk?: boolean;
          updated_at?: string;
          username?: string;
        };
        Relationships: [];
      };
      purchase_order_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          event_type: string;
          from_status:
            Database["public"]["Enums"]["purchase_order_status"] | null;
          id: string;
          notes: string | null;
          po_id: string;
          to_status:
            Database["public"]["Enums"]["purchase_order_status"] | null;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          event_type: string;
          from_status?:
            Database["public"]["Enums"]["purchase_order_status"] | null;
          id?: string;
          notes?: string | null;
          po_id: string;
          to_status?:
            Database["public"]["Enums"]["purchase_order_status"] | null;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          event_type?: string;
          from_status?:
            Database["public"]["Enums"]["purchase_order_status"] | null;
          id?: string;
          notes?: string | null;
          po_id?: string;
          to_status?:
            Database["public"]["Enums"]["purchase_order_status"] | null;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_order_events_actor_id_fkey";
            columns: ["actor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_events_po_id_fkey";
            columns: ["po_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_order_items: {
        Row: {
          accepted_qty: number;
          created_at: string;
          damaged_qty: number;
          discount: number | null;
          id: string;
          notes: string | null;
          ordered_qty: number;
          po_id: string;
          received_qty: number;
          rejected_qty: number;
          scheme_qty: number | null;
          scheme_type: string | null;
          scheme_value: number | null;
          supplier_product_id: string | null;
          tax_rate: number | null;
          unit_cost: number;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_qty?: number;
          created_at?: string;
          damaged_qty?: number;
          discount?: number | null;
          id?: string;
          notes?: string | null;
          ordered_qty: number;
          po_id: string;
          received_qty?: number;
          rejected_qty?: number;
          scheme_qty?: number | null;
          scheme_type?: string | null;
          scheme_value?: number | null;
          supplier_product_id?: string | null;
          tax_rate?: number | null;
          unit_cost: number;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          accepted_qty?: number;
          created_at?: string;
          damaged_qty?: number;
          discount?: number | null;
          id?: string;
          notes?: string | null;
          ordered_qty?: number;
          po_id?: string;
          received_qty?: number;
          rejected_qty?: number;
          scheme_qty?: number | null;
          scheme_type?: string | null;
          scheme_value?: number | null;
          supplier_product_id?: string | null;
          tax_rate?: number | null;
          unit_cost?: number;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_po_id_fkey";
            columns: ["po_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_items_supplier_product_id_fkey";
            columns: ["supplier_product_id"];
            isOneToOne: false;
            referencedRelation: "supplier_products";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_order_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_orders: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          cancelled_reason: string | null;
          closed_at: string | null;
          closed_by: string | null;
          created_at: string;
          expected_date: string | null;
          id: string;
          location_id: string;
          notes: string | null;
          order_date: string;
          ordered_at: string | null;
          ordered_by: string | null;
          po_no: string;
          requisition_id: string | null;
          status: Database["public"]["Enums"]["purchase_order_status"];
          submitted_at: string | null;
          supplier_id: string;
          terms: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          expected_date?: string | null;
          id?: string;
          location_id: string;
          notes?: string | null;
          order_date?: string;
          ordered_at?: string | null;
          ordered_by?: string | null;
          po_no: string;
          requisition_id?: string | null;
          status?: Database["public"]["Enums"]["purchase_order_status"];
          submitted_at?: string | null;
          supplier_id: string;
          terms?: string | null;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          created_at?: string;
          expected_date?: string | null;
          id?: string;
          location_id?: string;
          notes?: string | null;
          order_date?: string;
          ordered_at?: string | null;
          ordered_by?: string | null;
          po_no?: string;
          requisition_id?: string | null;
          status?: Database["public"]["Enums"]["purchase_order_status"];
          submitted_at?: string | null;
          supplier_id?: string;
          terms?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_orders_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_closed_by_fkey";
            columns: ["closed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_ordered_by_fkey";
            columns: ["ordered_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_requisition_id_fkey";
            columns: ["requisition_id"];
            isOneToOne: false;
            referencedRelation: "purchase_requisitions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_requisition_items: {
        Row: {
          created_at: string;
          id: string;
          notes: string | null;
          qty: number;
          requisition_id: string;
          unit_cost: number | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          notes?: string | null;
          qty: number;
          requisition_id: string;
          unit_cost?: number | null;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          notes?: string | null;
          qty?: number;
          requisition_id?: string;
          unit_cost?: number | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_requisition_items_requisition_id_fkey";
            columns: ["requisition_id"];
            isOneToOne: false;
            referencedRelation: "purchase_requisitions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_requisition_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_requisitions: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          closed_at: string | null;
          converted_at: string | null;
          created_at: string;
          id: string;
          notes: string | null;
          rejected_at: string | null;
          rejected_by: string | null;
          rejected_reason: string | null;
          requested_by: string;
          requested_for_location_id: string;
          requisition_no: string;
          status: Database["public"]["Enums"]["requisition_status"];
          submitted_at: string | null;
          supplier_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          closed_at?: string | null;
          converted_at?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          rejected_at?: string | null;
          rejected_by?: string | null;
          rejected_reason?: string | null;
          requested_by: string;
          requested_for_location_id: string;
          requisition_no: string;
          status?: Database["public"]["Enums"]["requisition_status"];
          submitted_at?: string | null;
          supplier_id?: string | null;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          closed_at?: string | null;
          converted_at?: string | null;
          created_at?: string;
          id?: string;
          notes?: string | null;
          rejected_at?: string | null;
          rejected_by?: string | null;
          rejected_reason?: string | null;
          requested_by?: string;
          requested_for_location_id?: string;
          requisition_no?: string;
          status?: Database["public"]["Enums"]["requisition_status"];
          submitted_at?: string | null;
          supplier_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_requisitions_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_requisitions_rejected_by_fkey";
            columns: ["rejected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_requisitions_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_requisitions_requested_for_location_id_fkey";
            columns: ["requested_for_location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_requisitions_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_return_items: {
        Row: {
          batch_id: string | null;
          created_at: string;
          grn_item_id: string;
          id: string;
          reason: string | null;
          return_id: string;
          return_qty: number;
          unit_cost: number;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          created_at?: string;
          grn_item_id: string;
          id?: string;
          reason?: string | null;
          return_id: string;
          return_qty: number;
          unit_cost: number;
          variant_id: string;
        };
        Update: {
          batch_id?: string | null;
          created_at?: string;
          grn_item_id?: string;
          id?: string;
          reason?: string | null;
          return_id?: string;
          return_qty?: number;
          unit_cost?: number;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_return_items_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_return_items_grn_item_id_fkey";
            columns: ["grn_item_id"];
            isOneToOne: false;
            referencedRelation: "goods_receipt_items";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_return_items_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "purchase_returns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_return_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      purchase_returns: {
        Row: {
          cancelled_at: string | null;
          cancelled_by: string | null;
          cancelled_reason: string | null;
          created_at: string;
          grn_id: string;
          id: string;
          location_id: string;
          notes: string | null;
          po_id: string | null;
          posted_at: string | null;
          posted_by: string | null;
          reason: string;
          return_date: string;
          return_no: string;
          status: Database["public"]["Enums"]["return_status"];
          supplier_credit_note_no: string | null;
          supplier_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          created_at?: string;
          grn_id: string;
          id?: string;
          location_id: string;
          notes?: string | null;
          po_id?: string | null;
          posted_at?: string | null;
          posted_by?: string | null;
          reason: string;
          return_date?: string;
          return_no: string;
          status?: Database["public"]["Enums"]["return_status"];
          supplier_credit_note_no?: string | null;
          supplier_id: string;
          updated_at?: string;
        };
        Update: {
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          created_at?: string;
          grn_id?: string;
          id?: string;
          location_id?: string;
          notes?: string | null;
          po_id?: string | null;
          posted_at?: string | null;
          posted_by?: string | null;
          reason?: string;
          return_date?: string;
          return_no?: string;
          status?: Database["public"]["Enums"]["return_status"];
          supplier_credit_note_no?: string | null;
          supplier_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "purchase_returns_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_returns_grn_id_fkey";
            columns: ["grn_id"];
            isOneToOne: false;
            referencedRelation: "goods_receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_returns_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_returns_po_id_fkey";
            columns: ["po_id"];
            isOneToOne: false;
            referencedRelation: "purchase_orders";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_returns_posted_by_fkey";
            columns: ["posted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "purchase_returns_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
        ];
      };
      reorder_rules: {
        Row: {
          created_at: string;
          created_by: string;
          id: string;
          is_active: boolean;
          location_id: string;
          reorder_point: number;
          target_qty: number;
          updated_at: string;
          updated_by: string | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by: string;
          id?: string;
          is_active?: boolean;
          location_id: string;
          reorder_point: number;
          target_qty: number;
          updated_at?: string;
          updated_by?: string | null;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string;
          id?: string;
          is_active?: boolean;
          location_id?: string;
          reorder_point?: number;
          target_qty?: number;
          updated_at?: string;
          updated_by?: string | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reorder_rules_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reorder_rules_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reorder_rules_updated_by_fkey";
            columns: ["updated_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "reorder_rules_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      role_permissions: {
        Row: {
          permission_id: string;
          role_id: string;
        };
        ComputedFields: never;
        Insert: {
          permission_id: string;
          role_id: string;
        };
        Update: {
          permission_id?: string;
          role_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "role_permissions_permission_id_fkey";
            columns: ["permission_id"];
            isOneToOne: false;
            referencedRelation: "permissions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "role_permissions_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
        ];
      };
      roles: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [];
      };
      sale_line_allocations: {
        Row: {
          batch_id: string | null;
          bin_id: string | null;
          created_at: string;
          id: string;
          qty: number;
          returned_qty: number;
          sale_id: string;
          sale_line_id: string;
          unit_cost: number;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          bin_id?: string | null;
          created_at?: string;
          id?: string;
          qty: number;
          returned_qty?: number;
          sale_id: string;
          sale_line_id: string;
          unit_cost?: number;
          variant_id: string;
        };
        Update: {
          batch_id?: string | null;
          bin_id?: string | null;
          created_at?: string;
          id?: string;
          qty?: number;
          returned_qty?: number;
          sale_id?: string;
          sale_line_id?: string;
          unit_cost?: number;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_line_allocations_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_line_allocations_bin_id_fkey";
            columns: ["bin_id"];
            isOneToOne: false;
            referencedRelation: "storage_bins";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_line_allocations_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_line_allocations_sale_line_id_fkey";
            columns: ["sale_line_id"];
            isOneToOne: false;
            referencedRelation: "sale_lines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_line_allocations_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_lines: {
        Row: {
          cost_amount: number;
          created_at: string;
          discount_amount: number;
          gst_amount: number;
          gst_rate: number;
          hsn_code: string | null;
          id: string;
          line_total: number;
          mrp: number | null;
          price_override: boolean;
          product_name: string;
          qty: number;
          sale_id: string;
          sku: string;
          taxable_value: number;
          unit_price: number;
          variant_id: string;
          variant_name: string;
        };
        ComputedFields: never;
        Insert: {
          cost_amount?: number;
          created_at?: string;
          discount_amount?: number;
          gst_amount?: number;
          gst_rate?: number;
          hsn_code?: string | null;
          id?: string;
          line_total?: number;
          mrp?: number | null;
          price_override?: boolean;
          product_name: string;
          qty: number;
          sale_id: string;
          sku: string;
          taxable_value?: number;
          unit_price: number;
          variant_id: string;
          variant_name: string;
        };
        Update: {
          cost_amount?: number;
          created_at?: string;
          discount_amount?: number;
          gst_amount?: number;
          gst_rate?: number;
          hsn_code?: string | null;
          id?: string;
          line_total?: number;
          mrp?: number | null;
          price_override?: boolean;
          product_name?: string;
          qty?: number;
          sale_id?: string;
          sku?: string;
          taxable_value?: number;
          unit_price?: number;
          variant_id?: string;
          variant_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_lines_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_lines_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_return_lines: {
        Row: {
          created_at: string;
          id: string;
          qty: number;
          refund_amount: number;
          return_id: string;
          sale_line_id: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          qty: number;
          refund_amount?: number;
          return_id: string;
          sale_line_id: string;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          qty?: number;
          refund_amount?: number;
          return_id?: string;
          sale_line_id?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_return_lines_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "sales_returns";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_return_lines_sale_line_id_fkey";
            columns: ["sale_line_id"];
            isOneToOne: false;
            referencedRelation: "sale_lines";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sale_return_lines_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_return_tenders: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          method: string;
          reference: string | null;
          return_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          method: string;
          reference?: string | null;
          return_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          method?: string;
          reference?: string | null;
          return_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_return_tenders_return_id_fkey";
            columns: ["return_id"];
            isOneToOne: false;
            referencedRelation: "sales_returns";
            referencedColumns: ["id"];
          },
        ];
      };
      sale_tenders: {
        Row: {
          amount: number;
          created_at: string;
          id: string;
          method: string;
          reference: string | null;
          sale_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          created_at?: string;
          id?: string;
          method: string;
          reference?: string | null;
          sale_id: string;
        };
        Update: {
          amount?: number;
          created_at?: string;
          id?: string;
          method?: string;
          reference?: string | null;
          sale_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sale_tenders_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
        ];
      };
      sales: {
        Row: {
          bill_discount_amount: number;
          bill_discount_type: string;
          bill_discount_value: number;
          coupon_code: string | null;
          coupon_id: string | null;
          created_at: string;
          customer_gstin: string | null;
          customer_id: string | null;
          customer_name: string | null;
          customer_phone: string | null;
          discount_total: number;
          due_total: number;
          extra_charge_amount: number;
          extra_charge_label: string | null;
          grand_total: number;
          gst_total: number;
          id: string;
          location_id: string;
          notes: string | null;
          paid_total: number;
          sale_no: string;
          sales_associate_id: string | null;
          sales_associate_name: string | null;
          shift_id: string;
          sold_by: string;
          station_id: string | null;
          status: string;
          taxable_total: number;
          void_reason: string | null;
          voided_at: string | null;
          voided_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          bill_discount_amount?: number;
          bill_discount_type?: string;
          bill_discount_value?: number;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          customer_gstin?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          customer_phone?: string | null;
          discount_total?: number;
          due_total?: number;
          extra_charge_amount?: number;
          extra_charge_label?: string | null;
          grand_total?: number;
          gst_total?: number;
          id?: string;
          location_id: string;
          notes?: string | null;
          paid_total?: number;
          sale_no: string;
          sales_associate_id?: string | null;
          sales_associate_name?: string | null;
          shift_id: string;
          sold_by: string;
          station_id?: string | null;
          status?: string;
          taxable_total?: number;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Update: {
          bill_discount_amount?: number;
          bill_discount_type?: string;
          bill_discount_value?: number;
          coupon_code?: string | null;
          coupon_id?: string | null;
          created_at?: string;
          customer_gstin?: string | null;
          customer_id?: string | null;
          customer_name?: string | null;
          customer_phone?: string | null;
          discount_total?: number;
          due_total?: number;
          extra_charge_amount?: number;
          extra_charge_label?: string | null;
          grand_total?: number;
          gst_total?: number;
          id?: string;
          location_id?: string;
          notes?: string | null;
          paid_total?: number;
          sale_no?: string;
          sales_associate_id?: string | null;
          sales_associate_name?: string | null;
          shift_id?: string;
          sold_by?: string;
          station_id?: string | null;
          status?: string;
          taxable_total?: number;
          void_reason?: string | null;
          voided_at?: string | null;
          voided_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sales_coupon_id_fkey";
            columns: ["coupon_id"];
            isOneToOne: false;
            referencedRelation: "pos_coupons";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_sales_associate_id_fkey";
            columns: ["sales_associate_id"];
            isOneToOne: false;
            referencedRelation: "pos_sales_associates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_shift_id_fkey";
            columns: ["shift_id"];
            isOneToOne: false;
            referencedRelation: "pos_shifts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_sold_by_fkey";
            columns: ["sold_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_station_id_fkey";
            columns: ["station_id"];
            isOneToOne: false;
            referencedRelation: "pos_stations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_voided_by_fkey";
            columns: ["voided_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      sales_returns: {
        Row: {
          created_at: string;
          id: string;
          location_id: string;
          processed_by: string;
          reason: string;
          refund_total: number;
          return_no: string;
          sale_id: string;
          shift_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          location_id: string;
          processed_by: string;
          reason: string;
          refund_total?: number;
          return_no: string;
          sale_id: string;
          shift_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          location_id?: string;
          processed_by?: string;
          reason?: string;
          refund_total?: number;
          return_no?: string;
          sale_id?: string;
          shift_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sales_returns_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_returns_processed_by_fkey";
            columns: ["processed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_returns_sale_id_fkey";
            columns: ["sale_id"];
            isOneToOne: false;
            referencedRelation: "sales";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sales_returns_shift_id_fkey";
            columns: ["shift_id"];
            isOneToOne: false;
            referencedRelation: "pos_shifts";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_adjustment_items: {
        Row: {
          adjustment_id: string;
          batch_id: string | null;
          bin_id: string | null;
          classification: string;
          created_at: string;
          id: string;
          qty_delta: number;
          unit_cost: number | null;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          adjustment_id: string;
          batch_id?: string | null;
          bin_id?: string | null;
          classification?: string;
          created_at?: string;
          id?: string;
          qty_delta: number;
          unit_cost?: number | null;
          variant_id: string;
        };
        Update: {
          adjustment_id?: string;
          batch_id?: string | null;
          bin_id?: string | null;
          classification?: string;
          created_at?: string;
          id?: string;
          qty_delta?: number;
          unit_cost?: number | null;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_adjustment_items_adjustment_id_fkey";
            columns: ["adjustment_id"];
            isOneToOne: false;
            referencedRelation: "stock_adjustments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_adjustment_items_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_adjustment_items_bin_id_fkey";
            columns: ["bin_id"];
            isOneToOne: false;
            referencedRelation: "storage_bins";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_adjustment_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_adjustments: {
        Row: {
          adjustment_no: string;
          approved_at: string | null;
          approved_by: string | null;
          created_at: string;
          id: string;
          location_id: string;
          movement_group_id: string | null;
          posted_at: string | null;
          reason: string;
          reference_no: string | null;
          rejected_at: string | null;
          rejected_by: string | null;
          rejected_reason: string | null;
          requested_by: string;
          status: Database["public"]["Enums"]["adjustment_status"];
          submitted_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          adjustment_no: string;
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          id?: string;
          location_id: string;
          movement_group_id?: string | null;
          posted_at?: string | null;
          reason: string;
          reference_no?: string | null;
          rejected_at?: string | null;
          rejected_by?: string | null;
          rejected_reason?: string | null;
          requested_by: string;
          status?: Database["public"]["Enums"]["adjustment_status"];
          submitted_at?: string;
          updated_at?: string;
        };
        Update: {
          adjustment_no?: string;
          approved_at?: string | null;
          approved_by?: string | null;
          created_at?: string;
          id?: string;
          location_id?: string;
          movement_group_id?: string | null;
          posted_at?: string | null;
          reason?: string;
          reference_no?: string | null;
          rejected_at?: string | null;
          rejected_by?: string | null;
          rejected_reason?: string | null;
          requested_by?: string;
          status?: Database["public"]["Enums"]["adjustment_status"];
          submitted_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_adjustments_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_adjustments_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_adjustments_rejected_by_fkey";
            columns: ["rejected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_adjustments_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_conversion_items: {
        Row: {
          batch_id: string | null;
          bin_id: string | null;
          conversion_id: string;
          created_at: string;
          from_classification: string;
          id: string;
          qty: number;
          to_classification: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          bin_id?: string | null;
          conversion_id: string;
          created_at?: string;
          from_classification?: string;
          id?: string;
          qty: number;
          to_classification: string;
          variant_id: string;
        };
        Update: {
          batch_id?: string | null;
          bin_id?: string | null;
          conversion_id?: string;
          created_at?: string;
          from_classification?: string;
          id?: string;
          qty?: number;
          to_classification?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_conversion_items_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_conversion_items_bin_id_fkey";
            columns: ["bin_id"];
            isOneToOne: false;
            referencedRelation: "storage_bins";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_conversion_items_conversion_id_fkey";
            columns: ["conversion_id"];
            isOneToOne: false;
            referencedRelation: "stock_conversions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_conversion_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_conversions: {
        Row: {
          approved_at: string | null;
          approved_by: string | null;
          conversion_no: string;
          created_at: string;
          id: string;
          location_id: string;
          movement_group_id: string | null;
          posted_at: string | null;
          reason: string;
          rejected_at: string | null;
          rejected_by: string | null;
          rejected_reason: string | null;
          requested_by: string;
          status: Database["public"]["Enums"]["conversion_status"];
          submitted_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          approved_at?: string | null;
          approved_by?: string | null;
          conversion_no: string;
          created_at?: string;
          id?: string;
          location_id: string;
          movement_group_id?: string | null;
          posted_at?: string | null;
          reason: string;
          rejected_at?: string | null;
          rejected_by?: string | null;
          rejected_reason?: string | null;
          requested_by: string;
          status?: Database["public"]["Enums"]["conversion_status"];
          submitted_at?: string;
          updated_at?: string;
        };
        Update: {
          approved_at?: string | null;
          approved_by?: string | null;
          conversion_no?: string;
          created_at?: string;
          id?: string;
          location_id?: string;
          movement_group_id?: string | null;
          posted_at?: string | null;
          reason?: string;
          rejected_at?: string | null;
          rejected_by?: string | null;
          rejected_reason?: string | null;
          requested_by?: string;
          status?: Database["public"]["Enums"]["conversion_status"];
          submitted_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_conversions_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_conversions_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_conversions_rejected_by_fkey";
            columns: ["rejected_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_conversions_requested_by_fkey";
            columns: ["requested_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_count_items: {
        Row: {
          batch_id: string | null;
          bin_id: string | null;
          classification: string;
          counted_at: string | null;
          counted_by: string | null;
          counted_qty: number | null;
          created_at: string;
          expected_qty: number;
          id: string;
          session_id: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          bin_id?: string | null;
          classification?: string;
          counted_at?: string | null;
          counted_by?: string | null;
          counted_qty?: number | null;
          created_at?: string;
          expected_qty: number;
          id?: string;
          session_id: string;
          variant_id: string;
        };
        Update: {
          batch_id?: string | null;
          bin_id?: string | null;
          classification?: string;
          counted_at?: string | null;
          counted_by?: string | null;
          counted_qty?: number | null;
          created_at?: string;
          expected_qty?: number;
          id?: string;
          session_id?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_count_items_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_items_bin_id_fkey";
            columns: ["bin_id"];
            isOneToOne: false;
            referencedRelation: "storage_bins";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_items_counted_by_fkey";
            columns: ["counted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_items_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "stock_count_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_count_sessions: {
        Row: {
          adjustment_id: string | null;
          approved_at: string | null;
          approved_by: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          cancelled_reason: string | null;
          count_no: string;
          created_at: string;
          id: string;
          location_id: string;
          notes: string | null;
          started_at: string;
          started_by: string;
          status: Database["public"]["Enums"]["stock_count_status"];
          submitted_at: string | null;
          submitted_by: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          adjustment_id?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          count_no: string;
          created_at?: string;
          id?: string;
          location_id: string;
          notes?: string | null;
          started_at?: string;
          started_by: string;
          status?: Database["public"]["Enums"]["stock_count_status"];
          submitted_at?: string | null;
          submitted_by?: string | null;
          updated_at?: string;
        };
        Update: {
          adjustment_id?: string | null;
          approved_at?: string | null;
          approved_by?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          cancelled_reason?: string | null;
          count_no?: string;
          created_at?: string;
          id?: string;
          location_id?: string;
          notes?: string | null;
          started_at?: string;
          started_by?: string;
          status?: Database["public"]["Enums"]["stock_count_status"];
          submitted_at?: string | null;
          submitted_by?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_count_sessions_adjustment_id_fkey";
            columns: ["adjustment_id"];
            isOneToOne: false;
            referencedRelation: "stock_adjustments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_sessions_approved_by_fkey";
            columns: ["approved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_sessions_cancelled_by_fkey";
            columns: ["cancelled_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_sessions_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_sessions_started_by_fkey";
            columns: ["started_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_count_sessions_submitted_by_fkey";
            columns: ["submitted_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_reservations: {
        Row: {
          batch_id: string | null;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          location_id: string;
          qty: number;
          reference_id: string;
          reference_type: string;
          status: string;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          location_id: string;
          qty: number;
          reference_id: string;
          reference_type: string;
          status?: string;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          batch_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          location_id?: string;
          qty?: number;
          reference_id?: string;
          reference_type?: string;
          status?: string;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_reservations_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_reservations_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_reservations_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_reservations_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_transfer_items: {
        Row: {
          batch_id: string | null;
          created_at: string;
          damaged_qty: number;
          dispatched_qty: number;
          id: string;
          received_qty: number;
          requested_qty: number;
          returned_qty: number;
          transfer_id: string;
          unit_cost: number;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          batch_id?: string | null;
          created_at?: string;
          damaged_qty?: number;
          dispatched_qty?: number;
          id?: string;
          received_qty?: number;
          requested_qty: number;
          returned_qty?: number;
          transfer_id: string;
          unit_cost?: number;
          variant_id: string;
        };
        Update: {
          batch_id?: string | null;
          created_at?: string;
          damaged_qty?: number;
          dispatched_qty?: number;
          id?: string;
          received_qty?: number;
          requested_qty?: number;
          returned_qty?: number;
          transfer_id?: string;
          unit_cost?: number;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_transfer_items_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "product_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_transfer_items_transfer_id_fkey";
            columns: ["transfer_id"];
            isOneToOne: false;
            referencedRelation: "stock_transfers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_transfer_items_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      stock_transfers: {
        Row: {
          created_at: string;
          created_by: string | null;
          destination_location_id: string;
          dispatched_at: string | null;
          id: string;
          reason: string | null;
          received_at: string | null;
          reference_no: string | null;
          source_location_id: string;
          status: string;
          transfer_no: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          destination_location_id: string;
          dispatched_at?: string | null;
          id?: string;
          reason?: string | null;
          received_at?: string | null;
          reference_no?: string | null;
          source_location_id: string;
          status?: string;
          transfer_no: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          destination_location_id?: string;
          dispatched_at?: string | null;
          id?: string;
          reason?: string | null;
          received_at?: string | null;
          reference_no?: string | null;
          source_location_id?: string;
          status?: string;
          transfer_no?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "stock_transfers_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_transfers_destination_location_id_fkey";
            columns: ["destination_location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "stock_transfers_source_location_id_fkey";
            columns: ["source_location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
        ];
      };
      storage_bins: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          location_id: string;
          name: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location_id: string;
          name?: string | null;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          location_id?: string;
          name?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "storage_bins_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier_products: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          is_preferred: boolean;
          last_cost: number | null;
          lead_time_days: number | null;
          moq: number | null;
          supplier_id: string;
          supplier_sku: string | null;
          updated_at: string;
          variant_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_preferred?: boolean;
          last_cost?: number | null;
          lead_time_days?: number | null;
          moq?: number | null;
          supplier_id: string;
          supplier_sku?: string | null;
          updated_at?: string;
          variant_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_preferred?: boolean;
          last_cost?: number | null;
          lead_time_days?: number | null;
          moq?: number | null;
          supplier_id?: string;
          supplier_sku?: string | null;
          updated_at?: string;
          variant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_products_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "suppliers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supplier_products_variant_id_fkey";
            columns: ["variant_id"];
            isOneToOne: false;
            referencedRelation: "product_variants";
            referencedColumns: ["id"];
          },
        ];
      };
      suppliers: {
        Row: {
          address: string | null;
          archived_at: string | null;
          code: string;
          contact_name: string | null;
          created_at: string;
          email: string | null;
          gstin: string | null;
          id: string;
          is_active: boolean;
          lead_time_days: number | null;
          name: string;
          payment_terms: string | null;
          phone: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          archived_at?: string | null;
          code: string;
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          gstin?: string | null;
          id?: string;
          is_active?: boolean;
          lead_time_days?: number | null;
          name: string;
          payment_terms?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          address?: string | null;
          archived_at?: string | null;
          code?: string;
          contact_name?: string | null;
          created_at?: string;
          email?: string | null;
          gstin?: string | null;
          id?: string;
          is_active?: boolean;
          lead_time_days?: number | null;
          name?: string;
          payment_terms?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      transfer_discrepancies: {
        Row: {
          created_at: string;
          id: string;
          qty: number;
          reason: string;
          resolved_at: string | null;
          resolved_by: string | null;
          status: string;
          transfer_id: string;
          transfer_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          qty: number;
          reason: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          transfer_id: string;
          transfer_item_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          qty?: number;
          reason?: string;
          resolved_at?: string | null;
          resolved_by?: string | null;
          status?: string;
          transfer_id?: string;
          transfer_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transfer_discrepancies_resolved_by_fkey";
            columns: ["resolved_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transfer_discrepancies_transfer_id_fkey";
            columns: ["transfer_id"];
            isOneToOne: false;
            referencedRelation: "stock_transfers";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transfer_discrepancies_transfer_item_id_fkey";
            columns: ["transfer_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_transfer_items";
            referencedColumns: ["id"];
          },
        ];
      };
      transfer_receipt_items: {
        Row: {
          created_at: string;
          damaged_qty: number;
          id: string;
          receipt_id: string;
          received_qty: number;
          transfer_item_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          damaged_qty?: number;
          id?: string;
          receipt_id: string;
          received_qty?: number;
          transfer_item_id: string;
        };
        Update: {
          created_at?: string;
          damaged_qty?: number;
          id?: string;
          receipt_id?: string;
          received_qty?: number;
          transfer_item_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transfer_receipt_items_receipt_id_fkey";
            columns: ["receipt_id"];
            isOneToOne: false;
            referencedRelation: "transfer_receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transfer_receipt_items_transfer_item_id_fkey";
            columns: ["transfer_item_id"];
            isOneToOne: false;
            referencedRelation: "stock_transfer_items";
            referencedColumns: ["id"];
          },
        ];
      };
      transfer_receipts: {
        Row: {
          created_at: string;
          id: string;
          notes: string | null;
          receipt_no: string;
          received_at: string;
          received_by: string | null;
          transfer_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          notes?: string | null;
          receipt_no: string;
          received_at?: string;
          received_by?: string | null;
          transfer_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          notes?: string | null;
          receipt_no?: string;
          received_at?: string;
          received_by?: string | null;
          transfer_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "transfer_receipts_received_by_fkey";
            columns: ["received_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "transfer_receipts_transfer_id_fkey";
            columns: ["transfer_id"];
            isOneToOne: false;
            referencedRelation: "stock_transfers";
            referencedColumns: ["id"];
          },
        ];
      };
      user_locations: {
        Row: {
          created_at: string;
          location_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          location_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          location_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_locations_location_id_fkey";
            columns: ["location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_locations_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          role_id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          role_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          role_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_role_id_fkey";
            columns: ["role_id"];
            isOneToOne: false;
            referencedRelation: "roles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "user_roles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      transfer_log: {
        Row: {
          created_at: string | null;
          destination_location_id: string | null;
          destination_location_name: string | null;
          line_count: number | null;
          movement_group_id: string | null;
          reason: string | null;
          reference_no: string | null;
          source_location_id: string | null;
          source_location_name: string | null;
          total_qty: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "inventory_movements_destination_location_id_fkey";
            columns: ["destination_location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movements_source_location_id_fkey";
            columns: ["source_location_id"];
            isOneToOne: false;
            referencedRelation: "locations";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Functions: {
      add_variant_barcode: {
        Args: {
          p_barcode: string;
          p_idempotency_key: string;
          p_kind: string;
          p_variant_id: string;
        };
        Returns: Json;
      };
      add_variant_batch: {
        Args: {
          p_idempotency_key: string;
          p_payload: Json;
          p_variant_id: string;
        };
        Returns: Json;
      };
      admin_create_pos_coupon: {
        Args: {
          p_code: string;
          p_description?: string;
          p_discount_type?: string;
          p_discount_value?: number;
          p_ends_at?: string;
          p_location_id?: string;
          p_max_discount_amount?: number;
          p_max_uses?: number;
          p_min_bill_amount?: number;
          p_starts_at?: string;
        };
        Returns: Json;
      };
      admin_create_pos_station: {
        Args: { p_location_id: string; p_name: string; p_passcode: string };
        Returns: Json;
      };
      admin_create_sales_associate:
        | { Args: { p_location_id: string; p_name: string }; Returns: Json }
        | {
            Args: {
              p_badge_code?: string;
              p_location_id: string;
              p_name: string;
              p_pin?: string;
            };
            Returns: Json;
          };
      admin_set_location_pickup: {
        Args: { p_location_id: string; p_pickup_enabled: boolean };
        Returns: undefined;
      };
      admin_set_staff_pos_kiosk: {
        Args: { p_pos_kiosk: boolean; p_user_id: string };
        Returns: undefined;
      };
      admin_update_pos_coupon: {
        Args: {
          p_code: string;
          p_description?: string;
          p_discount_type?: string;
          p_discount_value?: number;
          p_ends_at?: string;
          p_id: string;
          p_is_active?: boolean;
          p_location_id?: string;
          p_max_discount_amount?: number;
          p_max_uses?: number;
          p_min_bill_amount?: number;
          p_starts_at?: string;
        };
        Returns: Json;
      };
      admin_update_pos_station: {
        Args: {
          p_is_active: boolean;
          p_location_id: string;
          p_name: string;
          p_passcode: string;
          p_station_id: string;
        };
        Returns: Json;
      };
      admin_update_sales_associate:
        | {
            Args: {
              p_associate_id: string;
              p_is_active: boolean;
              p_location_id: string;
              p_name: string;
            };
            Returns: Json;
          }
        | {
            Args: {
              p_associate_id: string;
              p_badge_code?: string;
              p_clear_pin?: boolean;
              p_is_active: boolean;
              p_location_id: string;
              p_name: string;
              p_pin?: string;
            };
            Returns: Json;
          };
      admin_upsert_staff: {
        Args: {
          p_full_name: string;
          p_is_active: boolean;
          p_location_ids: string[];
          p_role_codes: string[];
          p_user_id: string;
        };
        Returns: Json;
      };
      approve_stock_count: {
        Args: {
          p_acknowledge_movements: boolean;
          p_idempotency_key: string;
          p_reason: string;
          p_session_id: string;
        };
        Returns: Json;
      };
      cancel_purchase_invoice: {
        Args: { p_grn_id: string; p_idempotency_key: string };
        Returns: Json;
      };
      cancel_stock_count: {
        Args: {
          p_idempotency_key: string;
          p_reason: string;
          p_session_id: string;
        };
        Returns: Json;
      };
      cancel_transfer: {
        Args: { p_idempotency_key: string; p_transfer_id: string };
        Returns: Json;
      };
      close_pos_shift: {
        Args: {
          p_counted_cash: number;
          p_idempotency_key: string;
          p_notes: string;
          p_shift_id: string;
        };
        Returns: Json;
      };
      close_transfer: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      complete_sale: {
        Args: {
          p_bill_discount_type?: string;
          p_bill_discount_value?: number;
          p_coupon_code?: string;
          p_customer_gstin: string;
          p_customer_name: string;
          p_customer_phone: string;
          p_extra_charge_amount?: number;
          p_extra_charge_label?: string;
          p_idempotency_key: string;
          p_lines: Json;
          p_location_id: string;
          p_notes: string;
          p_sales_associate_id?: string;
          p_tenders: Json;
        };
        Returns: Json;
      };
      complete_sale_with_customer: {
        Args: {
          p_bill_discount_type?: string;
          p_bill_discount_value?: number;
          p_coupon_code?: string;
          p_customer_gstin: string;
          p_customer_id: string;
          p_customer_name: string;
          p_customer_phone: string;
          p_extra_charge_amount?: number;
          p_extra_charge_label?: string;
          p_idempotency_key: string;
          p_lines: Json;
          p_location_id: string;
          p_notes: string;
          p_sales_associate_id?: string;
          p_tenders: Json;
        };
        Returns: Json;
      };
      create_catalog_item: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      create_goods_receipt: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      create_pos_customer: {
        Args: {
          p_email?: string;
          p_gstin?: string;
          p_location_id: string;
          p_name: string;
          p_phone?: string;
        };
        Returns: string;
      };
      create_product: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      create_purchase_order: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      create_purchase_requisition: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      create_purchase_return: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      create_sale_return: {
        Args: {
          p_idempotency_key: string;
          p_lines: Json;
          p_reason: string;
          p_sale_id: string;
          p_tenders: Json;
        };
        Returns: Json;
      };
      create_stock_adjustment: {
        Args: {
          p_idempotency_key: string;
          p_lines: Json;
          p_location_id: string;
          p_reason: string;
          p_reference_no: string;
        };
        Returns: Json;
      };
      create_stock_conversion: {
        Args: {
          p_idempotency_key: string;
          p_lines: Json;
          p_location_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      create_transfer: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      dispatch_transfer: {
        Args: { p_idempotency_key: string; p_transfer_id: string };
        Returns: Json;
      };
      get_next_pos_invoice_preview: {
        Args: { p_location_id?: string };
        Returns: string;
      };
      get_online_stock_snapshot: {
        Args: { p_variant_ids?: string[] };
        Returns: Json;
      };
      get_pos_dashboard: {
        Args: { p_from_day: string; p_location_id: string; p_to_day: string };
        Returns: Json;
      };
      get_pos_sales_metrics: { Args: { p_location_id: string }; Returns: Json };
      get_pos_shift_history: {
        Args: { p_limit?: number; p_location_id: string };
        Returns: Json;
      };
      get_pos_shift_summary: { Args: { p_shift_id: string }; Returns: Json };
      get_pos_station_session: { Args: { p_token: string }; Returns: Json };
      get_stock_summary: { Args: { p_location_id?: string }; Returns: Json };
      handover_online_pickup: {
        Args: {
          p_collected_amount?: number;
          p_collected_method?: string;
          p_external_order_id: string;
          p_idempotency_key: string;
          p_location_id: string;
          p_shift_id?: string;
        };
        Returns: Json;
      };
      has_location_access: {
        Args: { p_location_id: string };
        Returns: boolean;
      };
      has_permission: { Args: { p_permission: string }; Returns: boolean };
      list_network_availability: {
        Args: { p_location_id: string; p_query: string };
        Returns: {
          available: number;
          location_code: string;
          location_id: string;
          location_name: string;
          location_type: string;
          product_name: string;
          sku: string;
          variant_id: string;
          variant_name: string;
        }[];
      };
      list_network_locations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          code: string;
          location_id: string;
          name: string;
          type: string;
        }[];
      };
      list_replenishment_suggestions: {
        Args: { p_location_id: string };
        Returns: {
          available: number;
          product_name: string;
          reorder_point: number;
          rule_id: string;
          sku: string;
          suggested_qty: number;
          target_qty: number;
          variant_id: string;
          variant_name: string;
        }[];
      };
      list_transfer_request_candidates: {
        Args: {
          p_destination_location_id: string;
          p_limit?: number;
          p_offset?: number;
          p_out_of_stock_only?: boolean;
          p_query?: string;
        };
        Returns: {
          destination_available: number;
          other_locations: Json;
          product_name: string;
          sku: string;
          total_count: number;
          variant_id: string;
          variant_name: string;
        }[];
      };
      lock_pos_station: { Args: { p_token: string }; Returns: Json };
      merge_pos_customers: {
        Args: { p_duplicate_id: string; p_primary_id: string };
        Returns: Json;
      };
      open_pos_shift: {
        Args: {
          p_idempotency_key: string;
          p_location_id: string;
          p_opening_float: number;
        };
        Returns: Json;
      };
      pos_close_shift: {
        Args: {
          p_counted_cash: number;
          p_idempotency_key: string;
          p_notes: string;
          p_shift_id: string;
          p_station_session_token: string;
        };
        Returns: Json;
      };
      pos_complete_sale_with_customer: {
        Args: {
          p_bill_discount_type?: string;
          p_bill_discount_value?: number;
          p_coupon_code?: string;
          p_customer_gstin: string;
          p_customer_id: string;
          p_customer_name: string;
          p_customer_phone: string;
          p_extra_charge_amount?: number;
          p_extra_charge_label?: string;
          p_idempotency_key: string;
          p_lines: Json;
          p_notes: string;
          p_sales_associate_id?: string;
          p_station_session_token: string;
          p_tenders: Json;
        };
        Returns: Json;
      };
      pos_create_sale_return: {
        Args: {
          p_idempotency_key: string;
          p_lines: Json;
          p_reason: string;
          p_sale_id: string;
          p_station_session_token: string;
          p_tenders: Json;
        };
        Returns: Json;
      };
      pos_open_shift: {
        Args: {
          p_idempotency_key: string;
          p_opening_float: number;
          p_station_session_token: string;
        };
        Returns: Json;
      };
      pos_record_cash_movement: {
        Args: {
          p_amount: number;
          p_category?: string;
          p_idempotency_key: string;
          p_kind: string;
          p_reason: string;
          p_shift_id: string;
          p_station_session_token: string;
        };
        Returns: Json;
      };
      pos_void_sale: {
        Args: {
          p_idempotency_key: string;
          p_reason: string;
          p_sale_id: string;
          p_station_session_token: string;
        };
        Returns: Json;
      };
      post_adjustment: {
        Args: {
          p_idempotency_key: string;
          p_lines: Json;
          p_location_id: string;
          p_reason: string;
          p_reference_no: string;
        };
        Returns: Json;
      };
      post_goods_receipt: {
        Args: { p_grn_id: string; p_idempotency_key: string };
        Returns: Json;
      };
      post_opening_balance: {
        Args: {
          p_batch_id: string;
          p_bin_id: string;
          p_classification: string;
          p_idempotency_key: string;
          p_location_id: string;
          p_qty: number;
          p_reference_no: string;
          p_unit_cost: number;
          p_variant_id: string;
        };
        Returns: Json;
      };
      post_purchase_receipt: {
        Args: {
          p_idempotency_key: string;
          p_lines: Json;
          p_location_id: string;
          p_reference_no: string;
        };
        Returns: Json;
      };
      post_purchase_return: {
        Args: { p_idempotency_key: string; p_return_id: string };
        Returns: Json;
      };
      post_transfer: {
        Args: {
          p_destination_location_id: string;
          p_idempotency_key: string;
          p_lines: Json;
          p_reason: string;
          p_reference_no: string;
          p_source_location_id: string;
        };
        Returns: Json;
      };
      quarantine_stock: {
        Args: {
          p_idempotency_key: string;
          p_lines: Json;
          p_location_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      receive_transfer: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      record_pos_cash_movement: {
        Args: {
          p_amount: number;
          p_category?: string;
          p_idempotency_key: string;
          p_kind: string;
          p_reason: string;
          p_shift_id: string;
        };
        Returns: Json;
      };
      release_online_pickup: {
        Args: { p_external_order_id: string; p_idempotency_key: string };
        Returns: Json;
      };
      release_reservation: {
        Args: { p_idempotency_key: string; p_reservation_id: string };
        Returns: Json;
      };
      report_gst_summary: {
        Args: { p_from: string; p_location_id?: string; p_to: string };
        Returns: Json;
      };
      report_item_sales: {
        Args: { p_from: string; p_location_id?: string; p_to: string };
        Returns: Json;
      };
      report_sales_summary: {
        Args: { p_from: string; p_location_id?: string; p_to: string };
        Returns: Json;
      };
      report_tender_mix: {
        Args: { p_from: string; p_location_id?: string; p_to: string };
        Returns: Json;
      };
      request_transfer: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      reserve_online_pickup: {
        Args: {
          p_external_order_id: string;
          p_idempotency_key?: string;
          p_lines: Json;
          p_location_id: string;
          p_payment_status?: string;
        };
        Returns: Json;
      };
      reserve_stock: {
        Args: {
          p_batch_id: string;
          p_expires_at: string;
          p_idempotency_key: string;
          p_location_id: string;
          p_qty: number;
          p_reference_id: string;
          p_reference_type: string;
          p_variant_id: string;
        };
        Returns: Json;
      };
      reserve_transfer: {
        Args: { p_idempotency_key: string; p_transfer_id: string };
        Returns: Json;
      };
      resolve_quarantine: {
        Args: {
          p_action: string;
          p_idempotency_key: string;
          p_lines: Json;
          p_location_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      resolve_transfer_discrepancy: {
        Args: {
          p_discrepancy_id: string;
          p_idempotency_key: string;
          p_reason: string;
        };
        Returns: Json;
      };
      save_stock_count_lines: {
        Args: { p_items: Json; p_session_id: string };
        Returns: Json;
      };
      set_catalog_preset_discount: {
        Args: {
          p_entity: string;
          p_id: string;
          p_idempotency_key: string;
          p_preset_discount_percent: number;
        };
        Returns: Json;
      };
      set_catalog_status: {
        Args: {
          p_entity: string;
          p_id: string;
          p_idempotency_key: string;
          p_status: string;
        };
        Returns: Json;
      };
      set_reorder_rule: {
        Args: {
          p_idempotency_key: string;
          p_is_active: boolean;
          p_location_id: string;
          p_reorder_point: number;
          p_target_qty: number;
          p_variant_id: string;
        };
        Returns: Json;
      };
      start_stock_count: {
        Args: {
          p_idempotency_key: string;
          p_location_id: string;
          p_notes: string;
        };
        Returns: Json;
      };
      submit_stock_count: {
        Args: { p_idempotency_key: string; p_session_id: string };
        Returns: Json;
      };
      sync_online_customers: {
        Args: { p_customers: Json; p_location_id: string };
        Returns: Json;
      };
      transition_purchase_order: {
        Args: {
          p_action: string;
          p_idempotency_key: string;
          p_po_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      transition_purchase_requisition: {
        Args: {
          p_action: string;
          p_idempotency_key: string;
          p_reason: string;
          p_requisition_id: string;
        };
        Returns: Json;
      };
      transition_stock_adjustment: {
        Args: {
          p_action: string;
          p_adjustment_id: string;
          p_idempotency_key: string;
          p_reason: string;
        };
        Returns: Json;
      };
      transition_stock_conversion: {
        Args: {
          p_action: string;
          p_conversion_id: string;
          p_idempotency_key: string;
          p_reason: string;
        };
        Returns: Json;
      };
      transition_transfer: {
        Args: {
          p_action: string;
          p_idempotency_key: string;
          p_reason: string;
          p_transfer_id: string;
        };
        Returns: Json;
      };
      unlock_pos_station: {
        Args: { p_passcode: string; p_station_id: string };
        Returns: Json;
      };
      update_batch_selling_price: {
        Args: {
          p_batch_id: string;
          p_idempotency_key: string;
          p_selling_price: number;
        };
        Returns: Json;
      };
      update_catalog_item: {
        Args: {
          p_idempotency_key: string;
          p_payload: Json;
          p_product_id: string;
          p_variant_id: string;
        };
        Returns: Json;
      };
      update_pos_customer: {
        Args: {
          p_customer_id: string;
          p_email?: string;
          p_gstin?: string;
          p_name: string;
          p_phone?: string;
        };
        Returns: string;
      };
      update_product: {
        Args: {
          p_idempotency_key: string;
          p_payload: Json;
          p_product_id: string;
        };
        Returns: Json;
      };
      update_product_variant: {
        Args: {
          p_idempotency_key: string;
          p_payload: Json;
          p_variant_id: string;
        };
        Returns: Json;
      };
      validate_pos_coupon: {
        Args: { p_code: string; p_location_id: string; p_subtotal: number };
        Returns: Json;
      };
      verify_sales_associate_pin: {
        Args: { p_location_id: string; p_pin: string };
        Returns: Json;
      };
      void_sale: {
        Args: {
          p_idempotency_key: string;
          p_reason: string;
          p_sale_id: string;
        };
        Returns: Json;
      };
    };
    Enums: {
      adjustment_status: "submitted" | "posted" | "rejected";
      conversion_status: "submitted" | "posted" | "rejected";
      grn_status: "draft" | "posted" | "cancelled";
      purchase_order_status:
        | "draft"
        | "submitted"
        | "approved"
        | "ordered"
        | "partially_received"
        | "received"
        | "closed"
        | "cancelled"
        | "rejected";
      requisition_status:
        | "draft"
        | "submitted"
        | "approved"
        | "rejected"
        | "converted"
        | "closed";
      return_status: "draft" | "posted" | "cancelled";
      stock_count_status: "counting" | "submitted" | "approved" | "cancelled";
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      adjustment_status: ["submitted", "posted", "rejected"],
      conversion_status: ["submitted", "posted", "rejected"],
      grn_status: ["draft", "posted", "cancelled"],
      purchase_order_status: [
        "draft",
        "submitted",
        "approved",
        "ordered",
        "partially_received",
        "received",
        "closed",
        "cancelled",
        "rejected",
      ],
      requisition_status: [
        "draft",
        "submitted",
        "approved",
        "rejected",
        "converted",
        "closed",
      ],
      return_status: ["draft", "posted", "cancelled"],
      stock_count_status: ["counting", "submitted", "approved", "cancelled"],
    },
  },
} as const;
