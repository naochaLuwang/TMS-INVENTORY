export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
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
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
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
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          parent_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          parent_id?: string | null;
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
          po_item_id: string;
          quality_notes: string | null;
          quality_status: string;
          rejected_qty: number;
          scheme_qty: number | null;
          scheme_type: string | null;
          scheme_value: number | null;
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
          po_item_id: string;
          quality_notes?: string | null;
          quality_status?: string;
          rejected_qty?: number;
          scheme_qty?: number | null;
          scheme_type?: string | null;
          scheme_value?: number | null;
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
          po_item_id?: string;
          quality_notes?: string | null;
          quality_status?: string;
          rejected_qty?: number;
          scheme_qty?: number | null;
          scheme_type?: string | null;
          scheme_value?: number | null;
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
          po_id: string;
          posted_at: string | null;
          posted_by: string | null;
          receipt_date: string;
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
          po_id: string;
          posted_at?: string | null;
          posted_by?: string | null;
          receipt_date?: string;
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
          po_id?: string;
          posted_at?: string | null;
          posted_by?: string | null;
          receipt_date?: string;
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
          product_id: string;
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
          product_id: string;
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
          product_id?: string;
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
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id: string;
          is_active?: boolean;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string | null;
          full_name?: string | null;
          id?: string;
          is_active?: boolean;
          updated_at?: string;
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
          batch_id: string;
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
          batch_id: string;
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
          batch_id?: string;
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
          po_id: string;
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
          po_id: string;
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
          po_id?: string;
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
      close_transfer: {
        Args: { p_idempotency_key: string; p_payload: Json };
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
      create_product: {
        Args: { p_idempotency_key: string; p_payload: Json };
        Returns: Json;
      };
      create_product_variant: {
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
      release_reservation: {
        Args: { p_idempotency_key: string; p_reservation_id: string };
        Returns: Json;
      };
      request_transfer: {
        Args: { p_idempotency_key: string; p_payload: Json };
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
