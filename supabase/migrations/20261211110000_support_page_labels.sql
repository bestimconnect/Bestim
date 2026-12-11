-- BUG-020 (and BUG-033 for these lines): the support page named tabs that no longer exist («حسابي» > «اللغة», «سياراتي»).
-- Each how-to paragraph is replaced with the current path, in the app's Egyptian voice. replace() leaves a paragraph the dashboard already rewrote alone.
update public.site_pages set
  body_ar = replace(replace(replace(replace(body_ar,
    'اضغط زر + ، وستفتح شاشة واحدة تضيف منها السجل: بالصوت أو باليد.',
    'اضغط «سجّل» اللي في نص الشريط تحت، واختار «صوت» أو «يدوي».'),
    'من تبويب «حسابي» اختر «اللغة» ثم اللغة التي تريدها. سيُعاد تشغيل التطبيق لتطبيقها.',
    'اضغط زرار القائمة ☰ فوق، وادخل «المظهر واللغة» واختار اللغة. التطبيق هيفتح من الأول عشان يطبّقها.'),
    'من تبويب «سياراتي» أضف سيارة واختر الماركة والموديل من القائمة. يمكنك إضافة أكثر من سيارة والتنقل بينها.',
    'من تبويب «الجراج» اضغط «أضف سيارة» واختار الماركة والموديل من القائمة. تقدر تضيف أكتر من عربية وتتنقل بينهم.'),
    'من تبويب «حسابي» اضغط «شارك تاريخ السيارة»، ثم جهّز المشاركة واختر رمز QR أو الرابط. الرابط صالح لمدة 7 أيام، ويحصل المستلم على نسخة من السجل.',
    'من تبويب «الجراج» افتح العربية، وبعدين «جواز السيارة» ← «شارك مع المشتري». اختار مدة الرابط (7 أيام أو 30 أو من غير مدة)، وجهّز المشاركة، وابعت رمز QR أو الرابط. اللي بيستلمه بياخد نسخة من السجل.'),
  body_en = replace(replace(replace(replace(body_en,
    'Tap the + button. One sheet opens where you add the record, by voice or by hand.',
    'Tap Log in the middle of the bottom bar, then choose Voice or Manual.'),
    'In the Account tab, choose Language and then the language you want. The app will restart to apply it.',
    'Tap the ☰ menu at the top, open Appearance and language, and choose the language. The app restarts to apply it.'),
    'In the Cars tab, add a car and pick its brand and model from the list. You can add more than one car and switch between them.',
    'In the Garage tab, tap Add car and pick its brand and model from the list. You can add more than one car and switch between them.'),
    'In the Account tab, tap Share car history, then prepare the share and choose the QR code or the link. The link is valid for 7 days, and the receiver gets a copy of the history.',
    'In the Garage tab, open the car, then Car passport › Share with buyer. Choose how long the link lasts (7 days, 30 days or no limit), prepare the share and send the QR code or the link. The receiver gets a copy of the history.')
where slug = 'support';
