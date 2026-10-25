-- Migration: 20261025210000_wifi_and_roster_self_service.sql
-- Add Wi-Fi credentials and venue zone to event_config
-- Enable self-service roster updates and receipt generation

ALTER TABLE public.event_config 
    ADD COLUMN IF NOT EXISTS wifi_ssid TEXT DEFAULT 'Chalapathi-Vayuthon-5G',
    ADD COLUMN IF NOT EXISTS wifi_password TEXT DEFAULT 'innovate@vayu2026',
    ADD COLUMN IF NOT EXISTS venue_zone TEXT DEFAULT 'Innovation Hall & Ground Floor Labs';
