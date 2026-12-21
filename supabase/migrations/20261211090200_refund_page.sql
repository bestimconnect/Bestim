-- Q183/Q185: the refund policy as a site page (app Help tabs, website /refund), a line in the terms pointing to it,
-- and Bestim's address on the support and about pages.

insert into public.site_pages (slug, sort, title_ar, title_en, body_ar, body_en) values
  ('refund', 6, $b$سياسة الاسترداد$b$, $b$Refund policy$b$,
   $b$كل مزايا بستيم مجانية دلوقتي. لما الباقات المدفوعة تبدأ، القواعد دي هي اللي هتمشي.

## الفترة التجريبية المجانية

لو ألغيت أو طلبت استرداد خلال الفترة التجريبية، بترجعلك فلوسك كلها.

## بعد الاشتراك

تقدر تطلب استرداد المبلغ كله خلال 24 ساعة من الدفع، بشرط إنك متكونش سجلت أي سجل بصوتك (الذكاء الاصطناعي) من وقت الدفع. بعد الـ 24 ساعة، أو لو استخدمت التسجيل بالصوت، المبلغ مبيترجعش.

## لو لغيت الاشتراك

الباقة بتفضل شغالة معاك لحد آخر المدة اللي دفعتها، وبعدها مبتتجددش. بياناتك مبتتمسحش.

## لو عربياتك أكتر من الباقة

لو الباقة خلصت وعندك عربيات أكتر من اللي الباقة الجديدة تسمح بيها، هتختار العربية اللي هتكمل عليها. الباقي بيتقفل لحد ما تشترك تاني، وبياناته بتفضل محفوظة.

## إزاي تطلب الاسترداد

- لو اشتركت من App Store أو Google Play أو AppGallery، الاسترداد بيتم من المتجر نفسه وبقواعده، وإحنا بنساعدك لو احتجت.
- أو ابعتلنا على info@bestim-eg.com من الإيميل اللي على حسابك، واكتب تاريخ الدفع. بنرد خلال 3 أيام عمل.$b$,
   $b$Every Bestim feature is free for now. When paid plans start, these rules apply.

## Free trial

If you cancel or ask for a refund during a free trial, you get everything back.

## After you subscribe

You can ask for a full refund within 24 hours of paying, as long as you have not made any voice record (the AI feature) since paying. After 24 hours, or once voice has been used, the payment is not refunded.

## If you cancel

Your plan keeps working until the end of the period you paid for, then it does not renew. Your data is not deleted.

## If you have more cars than your plan allows

If a plan ends and you have more cars than the new plan allows, you pick the car you keep using. The others are locked until you subscribe again, and their data is kept.

## How to ask for a refund

- If you subscribed through the App Store, Google Play or AppGallery, refunds go through that store under its rules; we help if you need it.
- Or write to info@bestim-eg.com from the email on your account, with the payment date. We reply within 3 working days.$b$)
on conflict (slug) do nothing;

-- Terms: one line pointing to the refund page.
update public.site_pages
set body_ar = body_ar || E'\n\n## الاسترداد\n\nقواعد استرداد الاشتراكات في صفحة "سياسة الاسترداد".',
    body_en = body_en || E'\n\n## Refunds\n\nThe rules for refunding a subscription are on the "Refund policy" page.'
where slug = 'terms' and body_en not like '%Refund policy%';

-- Address (Ahmed, 2026-12-11).
update public.site_pages
set body_ar = body_ar || E'\n\n## العنوان\n\nالقاهرة، مدينة العبور، مصر.',
    body_en = body_en || E'\n\n## Address\n\nObour City, Cairo, Egypt.'
where slug in ('support', 'about') and body_en not like '%Obour%';
