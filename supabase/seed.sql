-- Realistic Demo Shop Seed Data (Kirana store with two customers sharing first name "Ramesh")
-- Safe to re-run (uses ON CONFLICT DO NOTHING)

insert into public.shops (id, owner_user_id, name, language_pref, transcript_opt_in, is_demo)
values (
  '00000000-0000-4000-8000-000000000001',
  null,
  'Sharma Kirana Store (Demo)',
  'hinglish',
  true,
  true
)
on conflict (id) do nothing;

insert into public.customers (id, shop_id, name, aliases, phone, note)
values
  (
    '00000000-0000-4000-8000-000000000101',
    '00000000-0000-4000-8000-000000000001',
    'Ramesh Kumar',
    array['Ramesh', 'रमेश', 'Rameshh', 'Gali wala Ramesh'],
    '+919800000001',
    'Gali wala'
  ),
  (
    '00000000-0000-4000-8000-000000000102',
    '00000000-0000-4000-8000-000000000001',
    'Ramesh Verma',
    array['Ramesh', 'रमेश', 'Dukaan wala Ramesh'],
    '+919800000002',
    'Dukaan wala'
  ),
  (
    '00000000-0000-4000-8000-000000000103',
    '00000000-0000-4000-8000-000000000001',
    'Sunita Devi',
    array['Sunita', 'सुनीता', 'Sunita ji'],
    '+919800000003',
    'Pass wali colony'
  ),
  (
    '00000000-0000-4000-8000-000000000104',
    '00000000-0000-4000-8000-000000000001',
    'Mohan Tailor',
    array['Mohan', 'मोहन', 'Tailor'],
    '+919800000004',
    'Chai aur biscuit'
  ),
  (
    '00000000-0000-4000-8000-000000000105',
    '00000000-0000-4000-8000-000000000001',
    'Haan',
    array['Haan ji', 'हां'],
    null,
    'Auto stand (test edge case: name sounds like affirmative)'
  )
on conflict (id) do nothing;

insert into public.entries (id, shop_id, customer_id, type, amount_paise, note, source, idempotency_key, created_at)
values
  (
    '00000000-0000-4000-8000-000000000201',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000101',
    'credit',
    45000,
    'Aata, cheeni',
    'manual',
    'seed-entry-ramesh-gali-1',
    now() - interval '2 days'
  ),
  (
    '00000000-0000-4000-8000-000000000202',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000102',
    'credit',
    82000,
    'Tel aur sabzi masala',
    'manual',
    'seed-entry-ramesh-dukaan-1',
    now() - interval '1 day'
  ),
  (
    '00000000-0000-4000-8000-000000000203',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000103',
    'credit',
    35000,
    'Doodh aur bread',
    'manual',
    'seed-entry-sunita-1',
    now() - interval '3 hours'
  ),
  (
    '00000000-0000-4000-8000-000000000204',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000103',
    'payment',
    20000,
    'Cash diya',
    'manual',
    'seed-entry-sunita-2',
    now() - interval '1 hour'
  ),
  (
    '00000000-0000-4000-8000-000000000205',
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000104',
    'credit',
    12500,
    'Chai, biscuit',
    'manual',
    'seed-entry-mohan-1',
    now() - interval '30 minutes'
  )
on conflict (id) do nothing;

