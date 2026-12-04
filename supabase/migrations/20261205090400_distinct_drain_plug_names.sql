-- Q164 (#73): two catalog parts were both called "Oil drain plug" in English. The transfer case one gets its own name.
-- The id stays (search history and visit lines keep pointing at it); the catalog_items trigger bumps catalog_meta, so phones refetch.
update public.catalog_items set name_en = 'Transfer case drain plug'
 where id = '764d00f8-bae8-d236-1e71-feabb9c1d38b' and name_en = 'Oil drain plug';
