-- Keep the stored-file guard aligned with the 5 MB Aadhaar upload policy.
ALTER TABLE application_documents
  ADD CONSTRAINT application_documents_aadhaar_max_size
  CHECK (document_type <> 'aadhaar' OR file_size_bytes <= 5242880);
