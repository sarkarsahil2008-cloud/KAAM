// Demo data. Run: npm run seed   (wipes existing data). All demo accounts use password Kaam@1234
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';
import { db, all, get, run, tx } from './db.js';
import { migrate } from './migrate.js';

await migrate();
const PASS = bcrypt.hashSync('Kaam@1234', 8);
const pad = (n) => String(n).padStart(2, '0');
const when = (days, hour = 10) => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`; };
const ago = (days, hour = 10) => when(-days, hour).replace('T', ' ') + ':00';

for (const t of ['refunds', 'transactions', 'reviews', 'messages', 'conversations', 'booking_events', 'reports', 'bookings', 'notifications', 'recently_viewed', 'favorites', 'addresses', 'listings', 'time_off', 'working_hours', 'portfolio', 'provider_categories', 'provider_profiles', 'announcements', 'users', 'categories'])
  await db.exec(`DELETE FROM ${t}`);

const CATS = [
  ['Electrician', '⚡', 'electrician,wiring,switch,fan,light,mcb,inverter,socket,short circuit,power'],
  ['Plumber', '🚰', 'plumber,tap,leak,pipe,bathroom,geyser,drain,tank,flush,water'],
  ['Carpenter', '🪚', 'carpenter,furniture,wood,door,cupboard,wardrobe,bed,table,sofa repair'],
  ['Painter', '🎨', 'painter,paint,wall,whitewash,putty,waterproofing,polish'],
  ['House Cleaning', '🧹', 'cleaning,cleaner,maid,deep clean,sofa cleaning,bathroom cleaning,kitchen cleaning,sweeping'],
  ['AC Repair', '❄️', 'ac repair,air conditioner,ac service,gas refill,cooling,split ac,window ac,ac'],
  ['Appliance Repair', '🔧', 'washing machine,fridge,refrigerator,microwave,oven,dishwasher,washer,tv repair,appliance,mixer,geyser repair'],
  ['Mobile Repair', '📱', 'mobile repair,phone repair,screen,battery,smartphone,iphone,android,display,charging'],
  ['Computer & Laptop', '💻', 'computer,laptop,pc,windows,virus,wifi,printer,network,data recovery,software'],
  ['Mechanic', '🏍️', 'mechanic,bike,car,scooter,two wheeler,engine,puncture,vehicle,garage'],
  ['Drivers', '🚗', 'driver,chauffeur,car driver,outstation,airport,cab,drive'],
  ['Tutors', '📚', 'tutor,teacher,tuition,maths,math,science,english,coaching,exam,class'],
  ['Photography', '📷', 'photographer,photo,wedding,shoot,portrait,event photography,pre-wedding'],
  ['Videography', '🎬', 'videographer,video,editing,reel,wedding video,drone,film'],
  ['Tailoring', '🧵', 'tailor,stitching,blouse,alteration,kurta,suit,dress,mekhela'],
  ['Beauty & Salon', '💄', 'beautician,salon,makeup,facial,bridal,haircut,mehndi,waxing,parlour'],
  ['Gardening', '🌿', 'gardener,garden,plants,lawn,landscaping,trimming,nursery'],
  ['Movers & Packers', '📦', 'movers,packers,shifting,relocation,loading,transport,house shifting,moving'],
  ['Construction', '🧱', 'construction,mason,labour,tiles,plaster,helper,bricks,renovation'],
  ['Graphic Design', '🖌️', 'graphic design,logo,poster,banner,canva,photoshop,branding,designer'],
  ['Freelance & Digital', '🧑‍💻', 'freelancer,website,developer,seo,content writing,typing,data entry,translation,app'],
  ['Event Workers', '🎪', 'event,wedding helper,catering staff,decoration,usher,tent,dj,waiter'],
  ['Personal Training', '🏋️', 'trainer,fitness,gym,yoga,workout,weight loss,diet,coach'],
  ['Pest Control', '🐜', 'pest control,termite,cockroach,mosquito,rat,bedbug'],
];
const MORE_CATS = [
  ['Home Appliance Repair', '🧺', 'home appliance repair,appliance service,washing machine,fridge,refrigerator,dishwasher,oven'],
  ['Electronics & TV Repair', '📺', 'electronics,television,tv repair,speaker,audio,remote,led tv'],
  ['Locksmith & Key Services', '🔑', 'locksmith,lock,key,door lock,smart lock,duplicate key'],
  ['Handyman & Home Maintenance', '🧰', 'handyman,home maintenance,small repairs,wall mounting,fixing,assembly'],
  ['Home Security & CCTV', '📹', 'cctv,security camera,alarm,home security,access control,installation'],
  ['Solar & Inverter Services', '☀️', 'solar panel,inverter,battery,solar installation,solar repair'],
  ['Water Purifier Services', '💧', 'water purifier,ro service,filter,water filter,installation,repair'],
  ['Laundry & Dry Cleaning', '👔', 'laundry,dry cleaning,ironing,clothes wash,pressing'],
  ['Sofa, Mattress & Carpet Cleaning', '🛋️', 'sofa cleaning,mattress cleaning,carpet cleaning,upholstery,steam cleaning'],
  ['Kitchen & Modular Fitting', '🍳', 'modular kitchen,kitchen fitting,cabinet,countertop,kitchen installation'],
  ['Interior Design & Decor', '🪴', 'interior design,home decor,space planning,interior decorator,3d interior'],
  ['Waterproofing & Roof Repair', '🏠', 'waterproofing,roof repair,terrace leakage,damp proofing,water leak'],
  ['Childcare & Babysitting', '🧸', 'childcare,babysitting,baby sitter,nanny,child minder'],
  ['Senior Care & Companionship', '🤝', 'senior care,elder care,companionship,caregiver,home attendant'],
  ['Home Nursing & Attendant Care', '🩺', 'home nursing,nurse,patient care,attendant,care at home'],
  ['Pet Sitting & Boarding', '🐾', 'pet sitting,pet boarding,dog boarding,cat sitting,pet care'],
  ['Pet Grooming & Training', '🐕', 'pet grooming,dog grooming,pet training,dog training,pet wash'],
  ['Cooks & Meal Preparation', '🥘', 'cook,home cook,meal prep,personal chef,daily cooking'],
  ['Catering Services', '🍽️', 'catering,caterer,food service,party catering,corporate catering'],
  ['Wedding Planning & Coordination', '💍', 'wedding planner,wedding planning,bridal coordination,event coordinator'],
  ['Event Planning & Production', '🎟️', 'event planner,event production,corporate events,party planning'],
  ['Event Decoration & Rentals', '🎈', 'event decoration,party decorator,stage decor,chairs,tent,rental'],
  ['DJs & Live Music', '🎧', 'dj,music,live band,singer,performer,sound system'],
  ['Dance & Choreography', '💃', 'dance,choreography,dance teacher,wedding dance,performance'],
  ['Yoga & Meditation', '🧘', 'yoga,meditation,mindfulness,yoga instructor,breathing'],
  ['Physiotherapy & Rehabilitation', '🦿', 'physiotherapy,physical therapy,rehabilitation,mobility,physio'],
  ['Nutrition & Diet Coaching', '🥗', 'nutrition,dietitian,diet coaching,meal plan,healthy eating'],
  ['Massage & Spa Services', '💆', 'massage,spa,relaxation,massage therapist,wellness'],
  ['Driving & Delivery Services', '🛵', 'driver,delivery,personal driver,courier,pickup,drop'],
  ['Vehicle Wash & Detailing', '🚘', 'car wash,vehicle wash,detailing,interior cleaning,polishing'],
  ['Travel & Tour Guides', '🧭', 'travel,tour guide,sightseeing,local guide,trip planning'],
  ['Music Lessons', '🎼', 'music lessons,instrument lessons,guitar,piano,vocal,singing'],
  ['Language Lessons', '🗣️', 'language lessons,spoken english,language tutor,conversation,pronunciation'],
  ['Career & Interview Coaching', '🎯', 'career coaching,interview preparation,resume,job search,career advice'],
  ['IT Support & Networking', '🖥️', 'it support,networking,wifi setup,router,server,computer support'],
  ['Digital Marketing & SEO', '📈', 'digital marketing,seo,search engine,social ads,online marketing'],
  ['Social Media & Content', '📱', 'social media,content creator,instagram,content strategy,copywriting'],
  ['Writing, Editing & Translation', '✍️', 'writing,editing,proofreading,translation,copywriter,transcription'],
  ['Virtual Assistant & Data Entry', '⌨️', 'virtual assistant,data entry,admin support,online research,typing'],
  ['Video Editing & Animation', '🎞️', 'video editing,animation,motion graphics,reels,post production'],
  ['Accounting & Tax Services', '🧾', 'accounting,bookkeeping,tax return,gst,financial records'],
  ['Legal & Documentation Help', '⚖️', 'legal,lawyer,documentation,notary,agreement,legal advice'],
  ['Business Consulting', '📊', 'business consulting,consultant,small business,strategy,operations'],
  ['Architecture & 3D Design', '📐', 'architect,architecture,3d design,building plans,interior render'],
  ['Agriculture & Farm Services', '🌾', 'agriculture,farm services,farm labour,crop,irrigation,gardening'],
  ['Security Guards & Event Safety', '🛡️', 'security guard,event security,bouncer,safety,watchman'],
];
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const cid = {};
for (const [name, icon, kw] of [...CATS, ...MORE_CATS]) cid[name] = (await run('INSERT INTO categories (name,slug,icon,keywords) VALUES (?,?,?,?)', name, slug(name), icon, kw)).lastInsertRowid;

const AREAS = { Dispur: [26.1433, 91.7898], Beltola: [26.1272, 91.7918], Ganeshguri: [26.1537, 91.788], 'Zoo Road': [26.165, 91.779], 'Six Mile': [26.136, 91.804], Maligaon: [26.152, 91.69], Chandmari: [26.1688, 91.764], Khanapara: [26.123, 91.823], Jalukbari: [26.156, 91.664], Hatigaon: [26.12, 91.8], Bhangagarh: [26.153, 91.756], 'Paltan Bazaar': [26.181, 91.75] };
const mkUser = async (name, email, phone, role = 'user') => (await run('INSERT INTO users (name,email,phone,password_hash,role,created_at) VALUES (?,?,?,?,?,?)', name, email, phone, PASS, role, ago(40))).lastInsertRowid;

// [name,email,phone, headline, bio, skills, years, area, cats, flags{emergency,remote,verified,featured,open}, listings[[cat,title,desc,model,price,minutes,loc,emerg]]]
const PROVIDERS = [
  ['Rupam Das', 'rupam@kaam.in', '9864010001', 'Licensed electrician · 9 yrs', 'Residential wiring, fault finding and fittings across Guwahati. I carry my own tools and testing equipment, and clean up after the job.', 'Wiring,MCB repair,Fan & light fitting,Inverter setup', 9, 'Dispur', ['Electrician'], { emergency: 1, verified: 'verified', featured: 1 },
    [['Electrician', 'Fan, light or switch fitting', 'Installation or replacement of ceiling fans, tube lights, switches and sockets. Price is per fitting; parts not included.', 'fixed', 299, 45, 'home_visit', 1], ['Electrician', 'Electrical fault diagnosis', 'Short circuit, tripping MCB, flickering lights. Hourly charge, I will quote parts separately before buying anything.', 'hourly', 350, 60, 'home_visit', 1]]],
  ['Anil Kalita', 'anil@kaam.in', '9864010002', 'Plumber for leaks, taps & bathrooms', 'Quick, tidy plumbing work. Leak repair, tap and flush replacement, geyser and water-tank fitting.', 'Leak repair,Bathroom fitting,Geyser installation,Drain unblocking,Water purifier service', 12, 'Beltola', ['Plumber', 'Water Purifier Services'], { emergency: 1, verified: 'verified' },
    [['Plumber', 'Tap / leak repair', 'Fixing dripping taps, leaking joints and pipes. Fixed price includes labour for up to one hour.', 'fixed', 249, 60, 'home_visit', 1], ['Plumber', 'Bathroom fitting & renovation', 'Full bathroom plumbing for new builds or renovation. Share photos and I will send a quotation.', 'quote', null, 480, 'home_visit', 0], ['Water Purifier Services', 'RO purifier installation & filter replacement', 'Install a domestic RO purifier or replace its filters. Parts are discussed before work begins.', 'fixed', 399, 60, 'home_visit', 0]]],
  ['Mohammad Rafiq', 'rafiq@kaam.in', '9864010003', 'AC service & repair specialist', 'All split and window AC brands. Gas refilling, jet-wash servicing, installation and uninstallation.', 'Split AC,Window AC,Gas refill,Installation', 7, 'Ganeshguri', ['AC Repair', 'Appliance Repair'], { verified: 'verified', featured: 1 },
    [['AC Repair', 'AC jet-wash service', 'Complete indoor and outdoor jet-wash service for split or window AC. Includes filter cleaning and cooling check.', 'fixed', 599, 60, 'home_visit', 0], ['AC Repair', 'AC gas refill & leak repair', 'Gas top-up with leak test. Final price depends on gas type and leak, so I send a quotation after inspection.', 'quote', null, 120, 'home_visit', 0]]],
  ['Tarun Phukan', 'tarun@kaam.in', '9864010004', 'Washing machine & fridge repair', 'Top-load and front-load washing machines, refrigerators and microwaves. Genuine spare parts with receipts.', 'Washing machine,Refrigerator,Microwave', 10, 'Zoo Road', ['Appliance Repair'], { verified: 'verified' },
    [['Appliance Repair', 'Washing machine repair', 'Not draining, not spinning, noisy drum. Visit and diagnosis charge is fixed; parts are extra and billed at cost.', 'fixed', 299, 60, 'home_visit', 0], ['Appliance Repair', 'Refrigerator repair', 'Cooling issues, compressor and thermostat checks for all brands.', 'hourly', 400, 60, 'home_visit', 0]]],
  ['Bhaskar Nath', 'bhaskar@kaam.in', '9864010005', 'Carpenter · furniture & repairs', 'Custom wardrobes, door repair, bed and table assembly. I also do polish and touch-ups.', 'Wardrobes,Door repair,Furniture assembly,Polish', 15, 'Six Mile', ['Carpenter'], { verified: 'verified' },
    [['Carpenter', 'Furniture assembly & repair', 'Flat-pack assembly, hinge and lock repair, drawer fixing.', 'hourly', 300, 90, 'home_visit', 0], ['Carpenter', 'Custom wardrobe / cupboard', 'Built to your measurements. I visit, measure and send a quotation with material options.', 'quote', null, 1440, 'home_visit', 0]]],
  ['Dipankar Bora', 'dipankar@kaam.in', '9864010006', 'House painter · interior & exterior', 'Neat interior and exterior painting, putty and waterproofing. Team of three available for bigger homes.', 'Interior,Exterior,Putty,Waterproofing', 11, 'Maligaon', ['Painter'], { verified: 'pending' },
    [['Painter', 'Room painting (per room)', 'Two coats of emulsion on walls and ceiling for one standard room. Paint cost is separate.', 'fixed', 3500, 480, 'home_visit', 0]]],
  ['Mamoni Gogoi', 'mamoni@kaam.in', '9864010007', 'Home deep-cleaning crew', 'A crew of two for deep cleaning kitchens, bathrooms and whole flats. We bring all equipment and eco-friendly solutions.', 'Deep cleaning,Kitchen,Bathroom,Sofa cleaning', 6, 'Chandmari', ['House Cleaning'], { verified: 'verified', featured: 1 },
    [['House Cleaning', 'Full home deep clean (2 BHK)', 'Floors, kitchen, bathrooms, windows and balcony for a 2 BHK flat. Two cleaners, about five hours.', 'fixed', 2499, 300, 'home_visit', 0], ['House Cleaning', 'Sofa & carpet shampoo', 'Machine shampoo and vacuum for sofas and carpets, priced per hour of work.', 'hourly', 450, 60, 'home_visit', 0]]],
  ['Jitu Saikia', 'jitu@kaam.in', '9864010008', 'Mobile screen & battery repair', 'Same-day screen, battery and charging-port repair at your doorstep. Warranty on parts.', 'Screen replacement,Battery,Charging port', 5, 'Paltan Bazaar', ['Mobile Repair'], { verified: 'verified' },
    [['Mobile Repair', 'Screen / battery replacement', 'Visit charge for screen or battery replacement. Part price quoted on the phone model before I come.', 'quote', null, 45, 'home_visit', 0]]],
  ['Nayan Hazarika', 'nayan@kaam.in', '9864010009', 'Laptop & PC technician (home + remote)', 'Windows reinstall, virus removal, slow laptop fixes, Wi-Fi and printer setup. Remote support available.', 'Windows,Virus removal,Wi-Fi,Printer setup,Data recovery,Router setup', 8, 'Bhangagarh', ['Computer & Laptop', 'IT Support & Networking'], { remote: 1, verified: 'verified' },
    [['Computer & Laptop', 'Laptop / PC repair at home', 'Diagnosis and repair of slow, crashing or non-booting computers.', 'hourly', 300, 60, 'home_visit', 0], ['Computer & Laptop', 'Remote tech support', 'Screen-share session to fix software issues, installs and Wi-Fi settings.', 'fixed', 199, 30, 'remote', 0], ['IT Support & Networking', 'Wi-Fi router setup & troubleshooting', 'Set up a home router, improve coverage and troubleshoot connection drops.', 'fixed', 499, 60, 'both', 0]]],
  ['Pranjal Barman', 'pranjal@kaam.in', '9864010010', 'Professional driver · city & outstation', '10 years of clean driving record. Airport transfers, outstation trips and daily driver on hire. Use your car.', 'Outstation,Airport transfer,Daily driver', 10, 'Khanapara', ['Drivers'], { verified: 'verified' },
    [['Drivers', 'Driver on hire (per hour)', 'Experienced driver for your own car within Guwahati.', 'hourly', 200, 120, 'home_visit', 0], ['Drivers', 'Outstation driver (per day)', 'Shillong, Kaziranga and beyond. Meals and stay are extra; quotation by route.', 'quote', null, 600, 'home_visit', 0]]],
  ['Ritu Sharma', 'ritu@kaam.in', '9864010011', 'Maths & science tutor · Class 6–12', 'M.Sc. Mathematics. Board and entrance exam preparation with weekly progress notes. Home or online.', 'Mathematics,Physics,Board exams,Spoken English', 6, 'Zoo Road', ['Tutors', 'Language Lessons'], { remote: 1, verified: 'verified', featured: 1 },
    [['Tutors', 'Home tuition (Class 6–10)', 'One-hour sessions at your home. Maths and science.', 'hourly', 400, 60, 'both', 0], ['Tutors', 'Online maths crash course', 'Four-session online course for board exam revision.', 'fixed', 1600, 240, 'remote', 0], ['Language Lessons', 'Online spoken English practice session', 'A one-to-one conversation session focused on fluency, pronunciation and everyday confidence.', 'hourly', 350, 60, 'remote', 0]]],
  ['Kunal Medhi', 'kunal@kaam.in', '9864010012', 'Wedding & portrait photographer', 'Candid wedding, pre-wedding and portrait photography across Assam. Edited photos delivered in two weeks.', 'Wedding,Portrait,Events,Editing', 7, 'Hatigaon', ['Photography', 'Videography'], { verified: 'verified' },
    [['Photography', 'Portrait / product shoot (2 hrs)', 'Two-hour shoot with 30 edited photos delivered digitally.', 'fixed', 3999, 120, 'home_visit', 0], ['Photography', 'Wedding photography', 'Full-day coverage. Tell me the dates and I will send a custom quotation.', 'quote', null, 600, 'home_visit', 0]]],
  ['Simran Kaur', 'simran@kaam.in', '9864010013', 'Beautician · home salon services', 'Facials, waxing, haircuts and bridal makeup at your home. Branded products, single-use kits.', 'Facial,Bridal makeup,Waxing,Haircut', 8, 'Ganeshguri', ['Beauty & Salon'], { verified: 'verified' },
    [['Beauty & Salon', 'Facial + cleanup at home', 'Hygienic single-use kit, 60-minute facial and cleanup.', 'fixed', 799, 60, 'home_visit', 0], ['Beauty & Salon', 'Bridal makeup', 'Trial and wedding-day makeup. Price depends on look and venue.', 'quote', null, 180, 'home_visit', 0]]],
  ['Hemanta Deka', 'hemanta@kaam.in', '9864010014', 'Movers & packers · local shifting', 'Careful packing and loading for flats and offices in Guwahati. Team of four with a Tata Ace.', 'Packing,Loading,Local transport', 9, 'Beltola', ['Movers & Packers'], { verified: 'verified' },
    [['Movers & Packers', 'Local house shifting', 'Tell us the floor, items and distance and we will quote an all-inclusive price.', 'quote', null, 480, 'home_visit', 0], ['Movers & Packers', 'Loading / unloading help (per hour)', 'Two labourers for loading or unloading.', 'hourly', 500, 60, 'home_visit', 0]]],
  ['Abhijit Roy', 'abhijit@kaam.in', '9864010015', 'Personal trainer · strength & weight loss', 'Certified trainer. Home workouts with minimal equipment, plus a simple diet plan you can actually follow.', 'Weight loss,Strength,Yoga', 5, 'Dispur', ['Personal Training'], { remote: 1, verified: 'unverified' },
    [['Personal Training', 'Personal training session', 'One-hour session at your home or online.', 'hourly', 600, 60, 'both', 0]]],
  ['Priya Choudhury', 'priya@kaam.in', '9864010016', 'Graphic designer · logos & social media', 'Logos, posters, social media kits and menus for small businesses. Two revisions included.', 'Logo,Poster,Social media,Branding', 4, 'Chandmari', ['Graphic Design', 'Freelance & Digital'], { remote: 1, verified: 'verified' },
    [['Graphic Design', 'Logo design', 'Three concepts, two revisions, and final files in PNG, SVG and PDF.', 'fixed', 2999, null, 'remote', 0], ['Graphic Design', 'Poster / banner design', 'Print-ready poster or banner for events and shops.', 'fixed', 799, null, 'remote', 0]]],
  ['Dolly Begum', 'dolly@kaam.in', '9864010017', 'Tailor · alterations & custom stitching', 'Blouse, kurta, mekhela chador and alterations. Pickup and delivery within the area.', 'Blouse,Alterations,Mekhela chador', 14, 'Jalukbari', ['Tailoring'], { verified: 'verified' },
    [['Tailoring', 'Blouse stitching', 'Custom-fit blouse with lining. Fabric is provided by you.', 'fixed', 450, null, 'home_visit', 0], ['Tailoring', 'Alterations (per garment)', 'Hemming, taking in or letting out.', 'fixed', 150, null, 'home_visit', 0]]],
  ['Bipul Kakati', 'bipul@kaam.in', '9864010018', 'Gardener & landscaping', 'Lawn care, plant trimming and terrace garden setup.', 'Lawn,Terrace garden,Pruning', 6, 'Six Mile', ['Gardening', 'Pest Control'], { verified: 'verified' },
    [['Gardening', 'Garden maintenance visit', 'Trimming, weeding and plant care, per hour.', 'hourly', 250, 120, 'home_visit', 0], ['Pest Control', 'Cockroach & ant treatment', 'Gel-based treatment for kitchens and bathrooms. Price per room.', 'fixed', 699, 60, 'home_visit', 0]]],
];

const ids = {};
const portDir = path.resolve('uploads', 'seed'); fs.mkdirSync(portDir, { recursive: true });
const svg = (icon, label, color) => `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400"><rect width="600" height="400" fill="${color}"/><text x="300" y="200" font-size="96" text-anchor="middle">${icon}</text><text x="300" y="290" font-family="sans-serif" font-size="26" fill="#1c1b1a" text-anchor="middle">${label}</text></svg>`;
const COLORS = ['#e8e1d3', '#dde7e1', '#e7dede', '#dfe3ee', '#ece5cf'];

await tx(async () => {
  await mkUser('KAAM Admin', 'admin@kaam.in', '9864000000', 'admin');
  for (let i = 0; i < PROVIDERS.length; i++) {
    const [name, email, phone, headline, bio, skills, yrs, area, cats, f, listings] = PROVIDERS[i];
    const id = await mkUser(name, email, phone); ids[name.split(' ')[0]] = id;
    await run('UPDATE users SET is_provider=1 WHERE id=?', id);
    const [lat, lng] = AREAS[area];
    await run('INSERT INTO provider_profiles (user_id,headline,bio,skills,experience_years,city,lat,lng,radius_km,home_visit,remote,emergency,verification,verification_doc,featured,available_now) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, headline, bio, skills, yrs, `${area}, Guwahati`, lat + (i % 3) * 0.002, lng - (i % 4) * 0.002, [8, 10, 12, 15, 20][i % 5], 1, f.remote ?? 0, f.emergency ?? 0, f.verified, f.verified !== 'unverified' ? '/uploads/seed/id.svg' : null, f.featured ?? 0, 1);
    for (const c of cats) await run('INSERT INTO provider_categories VALUES (?,?)', id, cid[c]);
    for (const wd of [1, 2, 3, 4, 5, 6]) await run('INSERT INTO working_hours VALUES (?,?,?,?)', id, wd, wd === 6 ? '10:00' : '09:00', wd === 6 ? '16:00' : '18:00');
    if (i % 3 === 0) await run('INSERT INTO working_hours VALUES (?,?,?,?)', id, 0, '10:00', '14:00');
    for (const [c, title, desc, model, price, mins, loc, em] of listings)
      await run('INSERT INTO listings (provider_id,category_id,title,description,pricing_model,price,duration_min,location_type,requirements,emergency) VALUES (?,?,?,?,?,?,?,?,?,?)', id, cid[c], title, desc, model, price, mins, loc, model === 'quote' ? 'Please share photos or details so I can quote accurately.' : '', em);
    if (i < 10) for (let k = 0; k < 3; k++) {
      const file = `p${id}-${k}.svg`; fs.writeFileSync(path.join(portDir, file), svg(CATS.find((c) => c[0] === cats[0])[1], `${cats[0]} work ${k + 1}`, COLORS[(i + k) % 5]));
      await run('INSERT INTO portfolio (provider_id,url,caption) VALUES (?,?,?)', id, `/uploads/seed/${file}`, `${cats[0]} work ${k + 1}`);
    }
  }
  fs.writeFileSync(path.join(portDir, 'id.svg'), svg('🪪', 'ID document (demo)', '#e8e1d3'));
  await run('INSERT INTO time_off (provider_id,date,note) VALUES (?,?,?)', ids.Anil, when(2).slice(0, 10), 'Family function');

  const cust = {
    Aarav: await mkUser('Aarav Sharma', 'aarav@kaam.in', '9864020001'), Neha: await mkUser('Neha Gupta', 'neha@kaam.in', '9864020002'),
    Rohit: await mkUser('Rohit Das', 'rohit@kaam.in', '9864020003'), Ananya: await mkUser('Ananya Borah', 'ananya@kaam.in', '9864020004'),
  };
  // Aarav is both a customer and a provider (one account, two roles)
  await run('UPDATE users SET is_provider=1 WHERE id=?', cust.Aarav);
  await run('INSERT INTO provider_profiles (user_id,headline,bio,skills,experience_years,city,lat,lng,radius_km,remote,verification) VALUES (?,?,?,?,?,?,?,?,?,?,?)', cust.Aarav, 'Freelance web developer', 'I build small-business websites and fix WordPress problems. Fully remote.', 'WordPress,HTML/CSS,JavaScript', 3, 'Dispur, Guwahati', 26.1433, 91.7898, 30, 1, 'unverified');
  await run('INSERT INTO provider_categories VALUES (?,?)', cust.Aarav, cid['Freelance & Digital']);
  for (const wd of [1, 2, 3, 4, 5]) await run('INSERT INTO working_hours VALUES (?,?,?,?)', cust.Aarav, wd, '10:00', '19:00');
  await run('INSERT INTO listings (provider_id,category_id,title,description,pricing_model,price,duration_min,location_type) VALUES (?,?,?,?,?,?,?,?)', cust.Aarav, cid['Freelance & Digital'], 'WordPress fixes & small websites', 'Fix errors, speed up, or build a simple business website.', 'hourly', 450, 60, 'remote');

  const addr = async (u, label, line, area, def) => await run('INSERT INTO addresses (user_id,label,line,city,lat,lng,is_default) VALUES (?,?,?,?,?,?,?)', u, label, line, `${area}, Guwahati`, AREAS[area][0] + 0.001, AREAS[area][1] + 0.001, def);
  await addr(cust.Aarav, 'Home', 'Flat 4B, Rukmini Apartments, GS Road', 'Dispur', 1); await addr(cust.Aarav, 'Parents', 'House 12, Lachit Nagar', 'Zoo Road', 0);
  await addr(cust.Neha, 'Home', 'Plot 7, Christian Basti', 'Ganeshguri', 1); await addr(cust.Rohit, 'Home', 'H. No 33, Beltola Tiniali', 'Beltola', 1); await addr(cust.Ananya, 'Home', 'Flat 2A, Chandmari Colony', 'Chandmari', 1);
  const A = async (u) => (await get('SELECT id FROM addresses WHERE user_id=? AND is_default=1', u)).id;
  const lid = async (pid, n = 0) => (await all('SELECT id,price,pricing_model,duration_min FROM listings WHERE provider_id=? ORDER BY id', pid))[n];

  // bookings: [cust, provider, listingIdx, status, dayOffset, hour, amount, desc, opts]
  const B = [];
  const book = async (c, p, n, status, day, hour, amount, desc, o = {}) => {
    const l = await lid(ids[p] ?? p, n), pid = ids[p] ?? p;
    const addressId = await A(cust[c]);
    const address = await get('SELECT * FROM addresses WHERE id=?', addressId);
    const { lastInsertRowid: id } = await run('INSERT INTO bookings (customer_id,provider_id,listing_id,address_id,address_snapshot,description,scheduled_at,status,quote_amount,agreed_amount,provider_done,created_at,updated_at,is_emergency,cancel_reason,cancelled_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      cust[c], pid, l.id, addressId, JSON.stringify({ label: address.label, line: address.line, city: address.city, lat: address.lat, lng: address.lng }), desc, when(day, hour), status, amount, ['confirmed', 'en_route', 'in_progress', 'completed', 'disputed'].includes(status) ? amount : null, o.done ? 1 : 0, ago(Math.abs(day) + 2), ago(Math.abs(day) + 1), o.emergency ? 1 : 0, o.cancel ?? null, o.cancel ? (o.byProvider ? pid : cust[c]) : null);
    await run('INSERT INTO booking_events (booking_id,status,actor_id,note,created_at) VALUES (?,?,?,?,?)', id, 'pending', cust[c], 'Request sent', ago(Math.abs(day) + 2));
    if (status !== 'pending') await run('INSERT INTO booking_events (booking_id,status,actor_id,note,created_at) VALUES (?,?,?,?,?)', id, status, pid, null, ago(Math.abs(day) + 1));
    const existing = await get('SELECT id FROM conversations WHERE customer_id=? AND provider_id=?', cust[c], pid);
    const conv = existing?.id ?? (await run('INSERT INTO conversations (customer_id,provider_id,booking_id) VALUES (?,?,?)', cust[c], pid, id)).lastInsertRowid;
    await run('INSERT INTO messages (conversation_id,sender_id,body,booking_id,read_at,created_at) VALUES (?,?,?,?,?,?)', conv, cust[c], desc, id, ago(Math.abs(day) + 1), ago(Math.abs(day) + 2));
    B.push({ id, c, pid, amount, status });
    return id;
  };
  const pay = async (bid, method, status = 'paid', days = 5) => {
    const b = await get('SELECT * FROM bookings WHERE id=?', bid), rate = 10, fee = Math.round(b.agreed_amount * rate / 100);
    await run('INSERT INTO transactions (booking_id,payer_id,payee_id,method,amount,commission_rate,commission_amount,provider_amount,status,is_test,gateway_ref,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', bid, b.customer_id, b.provider_id, method, b.agreed_amount, rate, fee, b.agreed_amount - fee, status, method === 'cash' ? 0 : 1, method === 'cash' ? null : 'sbx_' + bid + 'a1b2c3', ago(days));
  };
  const review = async (bid, rating, comment, reply = null) => { const b = await get('SELECT * FROM bookings WHERE id=?', bid); await run('INSERT INTO reviews (booking_id,customer_id,provider_id,rating,comment,reply,created_at) VALUES (?,?,?,?,?,?,?)', bid, b.customer_id, b.provider_id, rating, comment, reply, ago(3)); };

  // completed, paid, reviewed (gives the marketplace social proof)
  const done = [
    ['Neha', 'Rupam', 0, -12, 11, 598, 'Two ceiling fans need fitting in the bedroom and living room.', 'upi', 5, 'Very professional and on time. Fitted both fans neatly and cleaned up. Fair price.', 'Thank you Neha ji! Happy to help.'],
    ['Rohit', 'Rupam', 1, -20, 15, 700, 'Lights flicker whenever the geyser is on. Please check the wiring.', 'cash', 5, 'Found the loose connection in 30 minutes. Explained everything clearly.'],
    ['Ananya', 'Rupam', 0, -9, 10, 299, 'New switchboard for the kitchen.', 'card', 4, 'Good work, arrived a little late but called ahead.'],
    ['Aarav', 'Anil', 0, -15, 10, 249, 'Kitchen tap is dripping all night.', 'upi', 5, 'Fixed in 20 minutes. Charged exactly what was listed.'],
    ['Neha', 'Anil', 0, -30, 12, 249, 'Leak under bathroom sink.', 'cash', 4, 'Reliable and clean work.'],
    ['Rohit', 'Mohammad', 0, -18, 14, 599, 'Split AC not cooling well, due for service.', 'upi', 5, 'AC is cooling like new. Rafiq explained what he cleaned. Highly recommend.', 'Thanks Rohit! See you next season.'],
    ['Ananya', 'Mohammad', 0, -25, 11, 599, 'Bedroom AC service before summer.', 'netbanking', 5, 'Spotless service and very polite.'],
    ['Aarav', 'Mamoni', 0, -22, 9, 2499, 'Deep clean before Bihu guests arrive.', 'upi', 5, 'The crew was amazing. Kitchen looks brand new.'],
    ['Neha', 'Mamoni', 0, -35, 9, 2499, 'Move-in deep clean for our 2 BHK.', 'upi', 4, 'Thorough work. Balcony could have been better.', 'Thanks for the feedback, we will take care next time!'],
    ['Rohit', 'Ritu', 0, -14, 17, 800, 'Maths help for my son, Class 9, algebra.', 'cash', 5, 'My son has gained a lot of confidence. Explains patiently.'],
    ['Ananya', 'Ritu', 0, -21, 17, 800, 'Trigonometry doubts before the board prep.', 'upi', 5, 'Excellent teacher.'],
    ['Aarav', 'Nayan', 0, -11, 16, 600, 'Laptop very slow, takes 10 minutes to boot.', 'upi', 5, 'Cleaned malware and upgraded RAM advice. Runs fast now.'],
    ['Neha', 'Tarun', 0, -16, 13, 299, 'Washing machine not draining.', 'cash', 4, 'Diagnosed quickly. Spare part was extra but fairly priced.'],
    ['Ananya', 'Simran', 0, -13, 11, 799, 'Facial before a family wedding.', 'upi', 5, 'Simran is lovely and hygienic. Glowing skin!'],
    ['Rohit', 'Hemanta', 1, -28, 10, 1000, 'Need two helpers to unload furniture.', 'cash', 4, 'Hardworking team. Careful with the sofa.'],
    ['Neha', 'Priya', 1, -8, 12, 799, 'Poster for our society event.', 'upi', 5, 'Priya delivered in a day with great ideas.'],
    ['Aarav', 'Bhaskar', 0, -26, 11, 600, 'Fix wardrobe hinges and assemble a bookshelf.', 'cash', 5, 'Neat and well finished.'],
    ['Rohit', 'Kunal', 0, -40, 10, 3999, 'Family portrait shoot at home.', 'card', 5, 'Beautiful photos, delivered on time.'],
    ['Ananya', 'Dolly', 0, -19, 12, 450, 'Blouse stitching for a wedding.', 'cash', 5, 'Perfect fitting. Delivered right on time.'],
  ];
  for (const [c, p, n, day, hr, amt, desc, method, rating, comment, reply] of done) {
    const id = await book(c, p, n, 'completed', day, hr, amt, desc, { done: 1 });
    await pay(id, method, 'paid', Math.abs(day) - 1); await review(id, rating, comment, reply);
  }
  // live pipeline across every status
  await book('Neha', 'Rupam', 0, 'pending', 1, 11, null, 'Need to replace an old switchboard and fit a new fan in the study.');
  await book('Rohit', 'Rupam', 1, 'pending', 2, 15, null, 'Power trips every evening when the AC and microwave run together.');
  const q = await book('Ananya', 'Anil', 1, 'quotation_sent', 3, 10, 18500, 'Renovating the bathroom: need new fittings, shower and a geyser point.');
  await run('UPDATE bookings SET quote_note=? WHERE id=?', 'Includes labour for 2 days. Fittings are separate and billed at cost.', q);
  await book('Aarav', 'Mohammad', 0, 'accepted', 2, 14, 599, 'Bedroom split AC service please.');
  await book('Aarav', 'Mamoni', 1, 'confirmed', 4, 10, 450, 'Sofa shampoo for a 3-seater and two chairs.');
  await book('Neha', 'Tarun', 1, 'confirmed', 1, 15, 400, 'Fridge making a loud noise and cooling slowly.');
  await book('Rohit', 'Rupam', 0, 'in_progress', 0, new Date().getHours() > 9 ? new Date().getHours() : 10, 299, 'Fit two tube lights in the garage.');
  await book('Ananya', 'Nayan', 0, 'en_route', 0, Math.min(17, new Date().getHours() + 1), 300, 'Wi-Fi keeps dropping and printer is not detected.');
  await book('Rohit', 'Anil', 0, 'cancelled', -5, 10, null, 'Tap fitting.', { cancel: 'Plans changed, sorry!' });
  const disp = await book('Neha', 'Dipankar', 0, 'disputed', -4, 10, 3500, 'Paint one bedroom, two coats.');
  await run("INSERT INTO reports (reporter_id,target_type,target_id,kind,reason,created_at) VALUES (?,?,?,?,?,?)", cust.Neha, 'booking', disp, 'dispute', 'Only one coat was applied and the ceiling has visible patches. Provider refuses to return.', ago(3));
  const ja = await book('Rohit', 'Jitu', 0, 'completed', -2, 12, 1800, 'iPhone screen replacement.', { done: 1 }); await pay(ja, 'cash', 'pending_cash', 1);

  // pre-booking chat + more conversation
  const convRow = await get('SELECT id FROM conversations WHERE customer_id=? AND provider_id=?', cust.Neha, ids.Rupam);
  const conv = convRow?.id;
  const msg = async (c, s, b, d) => await run('INSERT INTO messages (conversation_id,sender_id,body,read_at,created_at) VALUES (?,?,?,?,?)', c, s, b, d ? ago(0, 9) : null, ago(0, 8));
  await msg(conv, ids.Rupam, 'Namaste! I can come tomorrow around 11. Which brand of switchboard do you want?', 0);
  const pc = (await run('INSERT INTO conversations (customer_id,provider_id) VALUES (?,?)', cust.Ananya, ids.Pranjal)).lastInsertRowid;
  await run('INSERT INTO messages (conversation_id,sender_id,body,read_at,created_at) VALUES (?,?,?,?,?)', pc, cust.Ananya, 'Hi, are you free this Saturday for an airport drop to Lokpriya Gopinath Bordoloi?', ago(1), ago(1, 9));
  await run('INSERT INTO messages (conversation_id,sender_id,body,created_at) VALUES (?,?,?,?)', pc, ids.Pranjal, 'Yes, I can do it. ₹1200 for the round trip with waiting up to 1 hour. Does that work?', ago(1, 10));

  await run('INSERT INTO favorites VALUES (?,?)', cust.Aarav, ids.Rupam); await run('INSERT INTO favorites VALUES (?,?)', cust.Aarav, ids.Mamoni); await run('INSERT INTO favorites VALUES (?,?)', cust.Neha, ids.Mohammad);
  await run('INSERT INTO recently_viewed (user_id,provider_id) VALUES (?,?)', cust.Aarav, ids.Kunal); await run('INSERT INTO recently_viewed (user_id,provider_id) VALUES (?,?)', cust.Aarav, ids.Ritu);
  await run("INSERT INTO reports (reporter_id,target_type,target_id,kind,reason,created_at) VALUES (?,?,?,?,?,?)", cust.Rohit, 'listing', (await lid(ids.Abhijit)).id, 'report', 'Listing claims certified training but no certificate was shown in the profile.', ago(2));
  await run("INSERT INTO reports (reporter_id,target_type,target_id,kind,reason,created_at) VALUES (?,?,?,?,?,?)", cust.Ananya, 'user', ids.Dipankar, 'complaint', 'Provider kept sending messages after I cancelled the booking.', ago(1));
  await run('INSERT INTO notifications (user_id,title,body,link,created_at) VALUES (?,?,?,?,?)', ids.Rupam, 'New booking request', 'Neha Gupta · Fan, light or switch fitting', '/bookings/' + B.find((b) => b.status === 'pending').id, ago(0, 8));
  await run('INSERT INTO notifications (user_id,title,body,created_at) VALUES (?,?,?,?)', cust.Aarav, 'Booking accepted', 'Mohammad Rafiq accepted at ₹599. Confirm to lock it in.', ago(0, 9));
  await run('INSERT INTO announcements (title,body,audience,created_at) VALUES (?,?,?,?)', 'Welcome to KAAM', 'Every skill, every profession. Providers set their own prices — no fixed rate cards.', 'all', ago(10));
});

const n = async (t) => (await get(`SELECT COUNT(*) n FROM ${t}`)).n;
console.log(`Seeded: ${await n('users')} users, ${await n('listings')} listings, ${await n('bookings')} bookings, ${await n('reviews')} reviews. Password for all demo accounts: Kaam@1234`);
console.log('Admin: admin@kaam.in · Customer+provider: aarav@kaam.in · Customer: neha@kaam.in · Provider: rupam@kaam.in');
