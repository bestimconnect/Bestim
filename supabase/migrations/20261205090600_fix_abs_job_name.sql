-- NEW-44 (QA 2026-11): the PDF extraction cut "ABS" off this job's Arabic name and doubled it in English.
-- The job_types trigger bumps catalog_meta.version, so phones refetch the catalog.
update public.job_types set name_ar = 'إصلاح الـ ABS', name_en = 'ABS repair'
 where id = '15fa93d7-3bf2-d3bc-3cf6-3f57e8406e85' and name_ar = 'إصلاح الـ';
