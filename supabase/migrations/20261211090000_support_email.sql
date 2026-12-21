-- Q183: the support address is info@bestim-eg.com (was the owner's Gmail) on every site/app page.
update public.site_pages
set body_ar = replace(body_ar, 'bestim.connect@gmail.com', 'info@bestim-eg.com'),
    body_en = replace(body_en, 'bestim.connect@gmail.com', 'info@bestim-eg.com')
where body_ar like '%bestim.connect@gmail.com%' or body_en like '%bestim.connect@gmail.com%';
