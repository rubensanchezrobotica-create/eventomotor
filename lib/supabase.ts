import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getVehicleType } from "@/lib/event-classification";
import { createEventSlug } from "@/lib/slug";
import { resolveFeaturedStatus } from "@/lib/temporary-featured-events";
import type {
  AgentRun,
  AgentRunInput,
  EventCandidate,
  EventCandidateCheck,
  EventCandidateCheckInsert,
  EventCandidateInput,
} from "@/lib/event-candidates/types";
import type { EventDataQuality, EventItem } from "@/types/event";
import type {
  StoryCollection,
  StoryContentBlock,
  StoryCreditRole,
  StoryEventRelationType,
  StoryRightsType,
  StoryStatus,
  StoryType,
} from "@/lib/stories/story-types";
import type {
  NewsletterCampaignDeliveryInsert,
  NewsletterCampaignDeliveryRow,
  NewsletterCampaignInsert,
  NewsletterCampaignRow,
  NewsletterCampaignUnsubscribeTokenInsert,
  NewsletterCampaignUnsubscribeTokenRow,
  NewsletterConfirmationTokenInsert,
  NewsletterConfirmationTokenRow,
  NewsletterConsentEventInsert,
  NewsletterConsentEventRow,
  NewsletterEmailEventInsert,
  NewsletterEmailEventRow,
  NewsletterPreferenceInsert,
  NewsletterPreferenceRow,
  NewsletterSuppressionInsert,
  NewsletterSuppressionRow,
  NewsletterSubscriberInsert,
  NewsletterSubscriberRow,
  NewsletterUnsubscribeTokenInsert,
  NewsletterUnsubscribeTokenRow,
  NewsletterWebhookReceiptInsert,
  NewsletterWebhookReceiptRow,
} from "@/lib/newsletter/types";

export type EventRow = {
  id: string;
  slug: string | null;
  title: string;
  championship: string | null;
  discipline: string | null;
  start_date: string;
  end_date: string | null;
  venue: string | null;
  city: string | null;
  province: string | null;
  region: string | null;
  country?: string | null;
  level: string | null;
  source: string | null;
  source_url: string | null;
  ticket_url: string | null;
  official_url?: string | null;
  registration_url?: string | null;
  image_url?: string | null;
  image_source_url?: string | null;
  event_status?: string | null;
  short_description?: string | null;
  long_description?: string | null;
  schedule_text?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  organizer_name?: string | null;
  organizer_url?: string | null;
  verified_at?: string | null;
  source_type?: string | null;
  confidence_score?: number | null;
  needs_review?: boolean | null;
  tags: string[] | null;
  vehicle_type: string | null;
  featured: boolean | null;
  visible: boolean | null;
  import_method: string | null;
  data_quality: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type EventUpsert = {
  id: string;
  slug?: string | null;
  title: string;
  championship?: string | null;
  discipline?: string | null;
  start_date: string;
  end_date?: string | null;
  venue?: string | null;
  city?: string | null;
  province?: string | null;
  region?: string | null;
  country?: string | null;
  level?: string | null;
  source?: string | null;
  source_url?: string | null;
  ticket_url?: string | null;
  official_url?: string | null;
  registration_url?: string | null;
  image_url?: string | null;
  image_source_url?: string | null;
  event_status?: string | null;
  short_description?: string | null;
  long_description?: string | null;
  schedule_text?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  organizer_name?: string | null;
  organizer_url?: string | null;
  verified_at?: string | null;
  source_type?: string | null;
  confidence_score?: number | null;
  needs_review?: boolean | null;
  tags?: string[] | null;
  vehicle_type?: string | null;
  featured?: boolean | null;
  visible?: boolean | null;
  import_method?: string | null;
  data_quality?: string | null;
  notes?: string | null;
  source_id?: string | null;
  updated_at?: string;
};

export type EventSubmissionRow = {
  id: string;
  event_name: string;
  start_date: string | null;
  end_date: string | null;
  city: string | null;
  province: string | null;
  venue: string | null;
  discipline: string | null;
  vehicle_type: string | null;
  source_url: string;
  ticket_url: string | null;
  description: string | null;
  organizer_name: string | null;
  contact_email: string;
  contact_phone: string | null;
  poster_url: string | null;
  status: string;
  created_at: string;
  updated_at: string;
};

export type EventSubmissionInsert = {
  event_name: string;
  start_date?: string | null;
  end_date?: string | null;
  city?: string | null;
  province?: string | null;
  venue?: string | null;
  discipline?: string | null;
  vehicle_type?: string | null;
  source_url: string;
  ticket_url?: string | null;
  description?: string | null;
  organizer_name?: string | null;
  contact_email: string;
  contact_phone?: string | null;
  poster_url?: string | null;
  status?: string;
};

export type StoryRow = {
  id: string;
  slug: string;
  status: StoryStatus;
  type: StoryType;
  collection: StoryCollection;
  title: string;
  dek: string;
  context_location: string | null;
  content_blocks: StoryContentBlock[];
  schema_version: number;
  hero_media_id: string | null;
  seo_title: string;
  seo_description: string;
  discipline_slugs: string[];
  territory_ids: string[];
  published_at: string | null;
  home_rank: number | null;
  created_at: string;
  updated_at: string;
  commercial_metadata?: import("./stories/story-commercial").StoryCommercialMetadata | null;
};

export type StoryInsert = {
  id?: string;
  slug?: string;
  status?: StoryStatus;
  type: StoryType;
  collection: StoryCollection;
  title?: string;
  dek?: string;
  context_location?: string | null;
  content_blocks?: StoryContentBlock[];
  schema_version?: number;
  hero_media_id?: string | null;
  seo_title?: string;
  seo_description?: string;
  discipline_slugs?: string[];
  territory_ids?: string[];
  published_at?: string | null;
  home_rank?: number | null;
  created_at?: string;
  updated_at?: string;
  commercial_metadata?: import("./stories/story-commercial").StoryCommercialMetadata | null;
};

export type StoryMediaRow = {
  id: string;
  story_id: string;
  bucket_id: string;
  object_path: string;
  width: number;
  height: number;
  mime_type: string;
  byte_size: number;
  alt_text: string;
  caption: string | null;
  credit: string | null;
  rights_type: StoryRightsType;
  rights_notes: string | null;
  created_at: string;
  updated_at: string;
};

export type StoryMediaInsert = {
  id: string;
  story_id: string;
  bucket_id: string;
  object_path: string;
  width: number;
  height: number;
  mime_type: string;
  byte_size: number;
  alt_text?: string;
  caption?: string | null;
  credit?: string | null;
  rights_type?: StoryRightsType;
  rights_notes?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type StoryMediaUpdate = Partial<
  Pick<
    StoryMediaRow,
    | "bucket_id"
    | "object_path"
    | "width"
    | "height"
    | "mime_type"
    | "byte_size"
    | "alt_text"
    | "caption"
    | "credit"
    | "rights_type"
    | "rights_notes"
    | "updated_at"
  >
>;

export type EditorialPersonRow = {
  id: string;
  display_name: string;
  active: boolean;
  created_at: string;
  updated_at: string;
};

export type EditorialPersonInsert = {
  id?: string;
  display_name: string;
  active?: boolean;
  created_at?: string;
  updated_at?: string;
};

export type StoryCreditRow = {
  story_id: string;
  person_id: string;
  role: StoryCreditRole;
  sort_order: number;
};

export type StoryCreditInsert = StoryCreditRow;

export type StoryEventRow = {
  story_id: string;
  event_id: string;
  relation_type: StoryEventRelationType;
  sort_order: number;
};

export type StoryEventInsert = StoryEventRow;

export type Database = {
  public: {
    Tables: {
      events: {
        Row: EventRow;
        Insert: EventUpsert;
        Update: Partial<EventUpsert>;
        Relationships: [];
      };
      event_submissions: {
        Row: EventSubmissionRow;
        Insert: EventSubmissionInsert;
        Update: Partial<EventSubmissionInsert>;
        Relationships: [];
      };
      stories: {
        Row: StoryRow;
        Insert: StoryInsert;
        Update: Partial<StoryInsert>;
        Relationships: [];
      };
      story_media: {
        Row: StoryMediaRow;
        Insert: StoryMediaInsert;
        Update: StoryMediaUpdate;
        Relationships: [];
      };
      editorial_people: {
        Row: EditorialPersonRow;
        Insert: EditorialPersonInsert;
        Update: Partial<EditorialPersonInsert>;
        Relationships: [];
      };
      story_credits: {
        Row: StoryCreditRow;
        Insert: StoryCreditInsert;
        Update: Partial<StoryCreditInsert>;
        Relationships: [];
      };
      story_events: {
        Row: StoryEventRow;
        Insert: StoryEventInsert;
        Update: Partial<StoryEventInsert>;
        Relationships: [];
      };
      agent_runs: {
        Row: AgentRun;
        Insert: AgentRunInput;
        Update: Partial<AgentRun>;
        Relationships: [];
      };
      event_candidates: {
        Row: EventCandidate;
        Insert: EventCandidateInput;
        Update: Partial<EventCandidate>;
        Relationships: [];
      };
      event_candidate_checks: {
        Row: EventCandidateCheck;
        Insert: EventCandidateCheckInsert;
        Update: Partial<EventCandidateCheck>;
        Relationships: [];
      };
      newsletter_subscribers: {
        Row: NewsletterSubscriberRow;
        Insert: NewsletterSubscriberInsert;
        Update: Partial<NewsletterSubscriberInsert>;
        Relationships: [];
      };
      newsletter_preferences: {
        Row: NewsletterPreferenceRow;
        Insert: NewsletterPreferenceInsert;
        Update: Partial<NewsletterPreferenceInsert>;
        Relationships: [];
      };
      newsletter_confirmation_tokens: {
        Row: NewsletterConfirmationTokenRow;
        Insert: NewsletterConfirmationTokenInsert;
        Update: Partial<NewsletterConfirmationTokenInsert>;
        Relationships: [];
      };
      newsletter_unsubscribe_tokens: {
        Row: NewsletterUnsubscribeTokenRow;
        Insert: NewsletterUnsubscribeTokenInsert;
        Update: Partial<NewsletterUnsubscribeTokenInsert>;
        Relationships: [];
      };
      newsletter_consent_events: {
        Row: NewsletterConsentEventRow;
        Insert: NewsletterConsentEventInsert;
        Update: Partial<NewsletterConsentEventInsert>;
        Relationships: [];
      };
      newsletter_email_events: {
        Row: NewsletterEmailEventRow;
        Insert: NewsletterEmailEventInsert;
        Update: Partial<NewsletterEmailEventInsert>;
        Relationships: [];
      };
      newsletter_suppressions: {
        Row: NewsletterSuppressionRow;
        Insert: NewsletterSuppressionInsert;
        Update: Partial<NewsletterSuppressionInsert>;
        Relationships: [];
      };
      newsletter_webhook_receipts: {
        Row: NewsletterWebhookReceiptRow;
        Insert: NewsletterWebhookReceiptInsert;
        Update: Partial<NewsletterWebhookReceiptInsert>;
        Relationships: [];
      };
      newsletter_campaigns: {
        Row: NewsletterCampaignRow;
        Insert: NewsletterCampaignInsert;
        Update: Partial<NewsletterCampaignInsert>;
        Relationships: [];
      };
      newsletter_campaign_deliveries: {
        Row: NewsletterCampaignDeliveryRow;
        Insert: NewsletterCampaignDeliveryInsert;
        Update: Partial<NewsletterCampaignDeliveryInsert>;
        Relationships: [];
      };
      newsletter_campaign_unsubscribe_tokens: {
        Row: NewsletterCampaignUnsubscribeTokenRow;
        Insert: NewsletterCampaignUnsubscribeTokenInsert;
        Update: Partial<NewsletterCampaignUnsubscribeTokenInsert>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      replace_story_credits: {
        Args: { p_story_id: string; p_expected_updated_at: string; p_credits: Array<{ person_id: string; role: StoryCreditRole; sort_order: number }> };
        Returns: StoryRow[];
      };
      replace_story_events: {
        Args: { p_story_id: string; p_expected_updated_at: string; p_relations: Array<{ event_id: string; relation_type: StoryEventRelationType; sort_order: number }> };
        Returns: StoryRow[];
      };
      publish_story: {
        Args: { p_story_id: string; p_expected_updated_at: string; p_request_id: string };
        Returns: StoryRow[];
      };
      request_newsletter_subscription: {
        Args: {
          p_email: string;
          p_email_normalized: string;
          p_token_hash: string;
          p_token_expires_at: string;
          p_source: string;
          p_consent_version: string;
          p_source_path?: string | null;
          p_source_detail?: string | null;
          p_language_code?: string;
          p_country_code?: string;
          p_province_slug?: string | null;
          p_region_slug?: string | null;
          p_ip_hash?: string | null;
        };
        Returns: Array<{
          outcome: string;
          subscriber_id: string | null;
          token_purpose: string | null;
        }>;
      };
      confirm_newsletter_subscription: {
        Args: { p_token_hash: string };
        Returns: Array<{
          outcome: string;
          subscriber_id: string | null;
        }>;
      };
      prepare_newsletter_welcome_delivery: {
        Args: {
          p_subscriber_id: string;
          p_token_hash: string;
          p_expires_at?: string | null;
        };
        Returns: Array<{
          subscriber_id: string;
          recipient_email: string;
          preferred_province: string | null;
          preferred_region: string | null;
          locale: string;
        }>;
      };
      unsubscribe_newsletter_subscriber: {
        Args: {
          p_subscriber_id: string;
          p_consent_version: string;
          p_source: string;
          p_source_path?: string | null;
          p_ip_hash?: string | null;
        };
        Returns: Array<{ outcome: string }>;
      };
      unsubscribe_newsletter_by_token: {
        Args: {
          p_token_hash: string;
          p_consent_version: string;
          p_source: string;
          p_source_path?: string | null;
          p_ip_hash?: string | null;
        };
        Returns: Array<{ outcome: string }>;
      };
      record_newsletter_provider_event: {
        Args: {
          p_provider: string;
          p_provider_event_id: string;
          p_provider_message_id: string | null;
          p_subscriber_id: string | null;
          p_event_type: string;
          p_is_permanent: boolean;
          p_occurred_at: string;
        };
        Returns: Array<{ outcome: string }>;
      };
      check_newsletter_delivery_eligibility: {
        Args: {
          p_subscriber_id: string;
          p_delivery_kind: string;
        };
        Returns: Array<{ outcome: string }>;
      };
      register_newsletter_outbound_delivery: {
        Args: {
          p_subscriber_id: string;
          p_provider_message_id: string;
          p_delivery_kind: string;
          p_occurred_at: string;
        };
        Returns: Array<{ outcome: string }>;
      };
      process_newsletter_resend_webhook: {
        Args: {
          p_svix_id: string;
          p_event_type: string;
          p_provider_message_id: string | null;
          p_occurred_at: string;
          p_recipient_email_normalized?: string | null;
          p_is_permanent?: boolean;
        };
        Returns: Array<{ outcome: string }>;
      };
      purge_stale_newsletter_pending: {
        Args: {
          p_batch_size?: number;
          p_cutoff?: string;
        };
        Returns: Array<{ purged_count: number }>;
      };
      preview_newsletter_campaign: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
        };
        Returns: Array<{
          campaign_id: string | null;
          campaign_status: string;
          eligible_count: number;
          prepared_count: number;
          sending_count: number;
          accepted_count: number;
          failed_count: number;
          unknown_count: number;
          retryable_count: number;
        }>;
      };
      prepare_newsletter_campaign: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
        };
        Returns: Array<{
          campaign_id: string;
          campaign_status: string;
          eligible_count: number;
          prepared_count: number;
          sending_count: number;
          accepted_count: number;
          failed_count: number;
          unknown_count: number;
          retryable_count: number;
        }>;
      };
      claim_newsletter_campaign_delivery: {
        Args: {
          p_campaign_id: string;
          p_token_hash: string;
          p_allow_retry?: boolean;
        };
        Returns: Array<{
          delivery_id: string;
          campaign_id: string;
          subscriber_id: string;
          recipient_email: string;
          claim_id: string;
          attempt_count: number;
          idempotency_key: string;
        }>;
      };
      preview_newsletter_campaign_v2: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
          p_content_manifest_digest: string;
        };
        Returns: Array<{
          campaign_id: string | null;
          campaign_status: string;
          audience_frozen_at: string | null;
          eligible_count: number;
          prepared_count: number;
          sending_count: number;
          accepted_count: number;
          failed_count: number;
          unknown_count: number;
          retryable_count: number;
          national_count: number;
          madrid_count: number;
          a_coruna_count: number;
          barcelona_count: number;
          excluded_count: number;
          duplicate_count: number;
          invalid_count: number;
        }>;
      };
      prepare_newsletter_campaign_v2: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
          p_content_manifest_digest: string;
        };
        Returns: Array<{
          campaign_id: string;
          campaign_status: string;
          audience_frozen_at: string;
          eligible_count: number;
          prepared_count: number;
          sending_count: number;
          accepted_count: number;
          failed_count: number;
          unknown_count: number;
          retryable_count: number;
          national_count: number;
          madrid_count: number;
          a_coruna_count: number;
          barcelona_count: number;
          excluded_count: number;
          duplicate_count: number;
          invalid_count: number;
        }>;
      };
      // Edition 17 RPC types are staged locally; deployment requires separate approval.
      preview_newsletter_campaign_edition_17: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
          p_content_manifest_digest: string;
        };
        Returns: Array<{
          campaign_id: string | null;
          campaign_status: string;
          audience_frozen_at: string | null;
          eligible_count: number;
          prepared_count: number;
          sending_count: number;
          accepted_count: number;
          failed_count: number;
          unknown_count: number;
          retryable_count: number;
          national_count: number;
          madrid_count: number;
          excluded_count: number;
          duplicate_count: number;
          invalid_count: number;
        }>;
      };
      prepare_newsletter_campaign_edition_17: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
          p_content_manifest_digest: string;
        };
        Returns: Database["public"]["Functions"]["preview_newsletter_campaign_edition_17"]["Returns"];
      };
      audit_newsletter_campaign_edition_17: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
          p_content_manifest_digest: string;
        };
        Returns: Array<{
          campaign_id: string;
          campaign_status: string;
          audience_frozen_at: string;
          delivery_count: number;
          prepared_count: number;
          sending_count: number;
          accepted_count: number;
          failed_count: number;
          unknown_count: number;
          national_count: number;
          madrid_count: number;
          duplicate_subscriber_count: number;
          duplicate_email_count: number;
          invalid_variant_count: number;
        }>;
      };
      preview_newsletter_campaign_edition_18: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
          p_content_manifest_digest: string;
        };
        Returns: Array<{
          campaign_id: string | null;
          campaign_status: string;
          audience_frozen_at: string | null;
          eligible_count: number;
          prepared_count: number;
          sending_count: number;
          accepted_count: number;
          failed_count: number;
          unknown_count: number;
          retryable_count: number;
          national_count: number;
          madrid_count: number;
          excluded_count: number;
          duplicate_count: number;
          invalid_count: number;
        }>;
      };
      prepare_newsletter_campaign_edition_18: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
          p_content_manifest_digest: string;
        };
        Returns: Database["public"]["Functions"]["preview_newsletter_campaign_edition_18"]["Returns"];
      };
      audit_newsletter_campaign_edition_18: {
        Args: {
          p_edition_key: string;
          p_subject: string;
          p_html_sha256: string;
          p_text_sha256: string;
          p_content_manifest_digest: string;
        };
        Returns: Array<{
          campaign_id: string;
          campaign_status: string;
          audience_frozen_at: string;
          delivery_count: number;
          prepared_count: number;
          sending_count: number;
          accepted_count: number;
          failed_count: number;
          unknown_count: number;
          national_count: number;
          madrid_count: number;
          duplicate_subscriber_count: number;
          duplicate_email_count: number;
          invalid_variant_count: number;
        }>;
      };
      claim_newsletter_campaign_delivery_v2: {
        Args: {
          p_campaign_id: string;
          p_token_hash: string;
          p_allow_retry?: boolean;
        };
        Returns: Array<{
          delivery_id: string;
          campaign_id: string;
          subscriber_id: string;
          recipient_email: string;
          claim_id: string;
          attempt_count: number;
          idempotency_key: string;
          content_variant: "national" | "madrid" | "a-coruna" | "barcelona";
        }>;
      };
      record_newsletter_campaign_delivery_accepted: {
        Args: {
          p_delivery_id: string;
          p_claim_id: string;
          p_provider_message_id: string;
          p_occurred_at: string;
        };
        Returns: Array<{ outcome: string }>;
      };
      record_newsletter_campaign_delivery_failed: {
        Args: {
          p_delivery_id: string;
          p_claim_id: string;
          p_error_code: string;
          p_retryable: boolean;
          p_occurred_at: string;
        };
        Returns: Array<{ outcome: string }>;
      };
      record_newsletter_campaign_delivery_unknown: {
        Args: {
          p_delivery_id: string;
          p_claim_id: string;
          p_error_code: string;
          p_occurred_at: string;
        };
        Returns: Array<{ outcome: string }>;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export function createSupabaseServerClient(): SupabaseClient<Database> | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    return null;
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function mapEventRowToEventItem(row: EventRow): EventItem {
  const vehicleType = getVehicleType({
    title: row.title,
    championship: row.championship || undefined,
    discipline: row.discipline || undefined,
    tags: row.tags || undefined,
    source: row.source || undefined,
    vehicle_type: row.vehicle_type,
  });

  const sourceUrl = row.source_url || "";
  const ticketUrl = row.ticket_url || "";
  const dataQuality: EventDataQuality =
    row.data_quality === "needs_review" ||
    row.data_quality === "draft" ||
    row.data_quality === "reviewed" ||
    row.data_quality === "published" ||
    row.data_quality === "cancelled" ||
    row.data_quality === "pending_date"
      ? row.data_quality
      : "reviewed";

  // Event v2 fields are optional until the manual Supabase migration is applied.
  return {
    id: row.id,
    slug: row.slug || createEventSlug(row.title, row.start_date),
    title: row.title,
    championship: row.championship || row.discipline || "Motociclismo",
    discipline: row.discipline || "Motociclismo",
    start: row.start_date,
    end: row.end_date || row.start_date,
    venue: row.venue || "Por confirmar",
    city: row.city || "Por confirmar",
    province: row.province || "Por confirmar",
    region: row.region || row.province || "Por confirmar",
    country: row.country || "ES",
    level: row.level || "Publicado",
    source: row.source || "Supabase",
    sourceUrl,
    officialUrl: row.official_url || "",
    ticketUrl,
    registrationUrl: row.registration_url || "",
    imageUrl: row.image_url || "",
    image_url: row.image_url || "",
    imageSourceUrl: row.image_source_url || "",
    eventStatus: row.event_status || "",
    shortDescription: row.short_description || "",
    longDescription: row.long_description || "",
    scheduleText: row.schedule_text || "",
    address: row.address || "",
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    organizerName: row.organizer_name || "",
    organizerUrl: row.organizer_url || "",
    verifiedAt: row.verified_at || "",
    sourceType: row.source_type || "",
    confidenceScore: row.confidence_score ?? null,
    needsReview: row.needs_review ?? row.data_quality === "needs_review",
    tags: row.tags?.length ? row.tags : [row.discipline || "Motociclismo"],
    vehicleType,
    vehicle_type: vehicleType,
    featured: resolveFeaturedStatus(row.slug, row.featured),
    visible: row.visible !== false,
    importMethod: row.import_method || "",
    dataQuality,
    notes: row.notes || "",
  };
}
