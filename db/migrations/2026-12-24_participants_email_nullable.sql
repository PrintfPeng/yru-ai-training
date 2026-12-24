-- Email is no longer mandatory on registration forms.
-- Participants without one are stored with NULL; the UNIQUE key still blocks
-- duplicate addresses (MySQL allows many NULLs in a UNIQUE key).
-- Run BEFORE restarting the API. Safe to run more than once.
ALTER TABLE `participants`
  MODIFY COLUMN `email` VARCHAR(150) NULL COMMENT 'อีเมล (ไม่ซ้ำ, ไม่บังคับ)';
