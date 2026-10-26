-- Migration: 20261026030000_event_live_stream_fields.sql
-- Add live stream broadcasting configuration to event_config

ALTER TABLE public.event_config
  ADD COLUMN IF NOT EXISTS live_stream_url TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS live_stream_title TEXT DEFAULT '',
  ADD COLUMN IF NOT EXISTS live_stream_status TEXT DEFAULT 'standby'
    CHECK (live_stream_status IN ('live', 'standby', 'offline')),
  ADD COLUMN IF NOT EXISTS live_stream_description TEXT DEFAULT '';
