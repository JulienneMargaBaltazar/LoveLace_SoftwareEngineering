-- Minimal stand-ins for Supabase-only objects, for a plain local PostgreSQL rebuild.
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text);
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS 'SELECT NULL::uuid';
CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS 'SELECT ''{}''::jsonb';
DO 'BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END';
DO 'BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END';
