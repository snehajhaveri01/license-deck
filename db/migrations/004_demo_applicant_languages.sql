UPDATE applications
SET applicant_language = 'gu'
WHERE (id, applicant_name) IN (
  (5, 'Pooja Solanki'),
  (6, 'Rakesh Chauhan'),
  (7, 'Nirali Parmar')
)
AND applicant_language <> 'gu';
