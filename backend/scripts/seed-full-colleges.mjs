#!/usr/bin/env node
/**
 * VAYUTHON: Comprehensive Higher Education Institutions Seeder
 * 
 * Seeds universities, institutes of national importance (IITs, NITs, IIITs, BITS, IISc),
 * state & central universities, and colleges across Andhra Pradesh, Telangana, and India.
 * 
 * STRICT ISOLATION CONSTRAINT:
 * All seeded institutions are given:
 *   status: 'approved'
 *   partner_status: 'interested' (NEVER 'partner')
 *   logo_consent: false
 * 
 * This ensures they are instantly searchable during registration without
 * leaking into the Partner Recognition Programme or Partner Wall.
 */

import { createClient } from '@supabase/supabase-js';

export function normalizeCollegeName(name) {
  if (!name) return '';
  return name
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const PREMIER_INSTITUTIONS = [
  // --- Chalapathi Educational Society Institutions ---
  {
    name: 'Chalapathi Institute of Technology (CIT)',
    aliases: ['CIT', 'Chalapathi Tech', 'CIT Mothadaka'],
    city: 'Guntur',
    state: 'Andhra Pradesh',
    student_strength: 3500,
  },
  {
    name: 'Chalapathi Institute of Engineering and Technology (CIET)',
    aliases: ['CIET', 'Chalapathi Lam'],
    city: 'Guntur',
    state: 'Andhra Pradesh',
    student_strength: 3200,
  },
  {
    name: 'Chalapathi University',
    aliases: ['CU', 'Chalapathi Univ'],
    city: 'Guntur',
    state: 'Andhra Pradesh',
    student_strength: 4000,
  },
  {
    name: 'Chalapathi Institute of Pharmaceutical Sciences (CLPT)',
    aliases: ['CLPT', 'Chalapathi Pharmacy'],
    city: 'Guntur',
    state: 'Andhra Pradesh',
    student_strength: 1500,
  },

  // --- Indian Institutes of Technology (IITs) ---
  { name: 'Indian Institute of Technology (IIT) Bombay', aliases: ['IITB', 'IIT Bombay'], city: 'Mumbai', state: 'Maharashtra', student_strength: 12500 },
  { name: 'Indian Institute of Technology (IIT) Delhi', aliases: ['IITD', 'IIT Delhi'], city: 'New Delhi', state: 'Delhi', student_strength: 11500 },
  { name: 'Indian Institute of Technology (IIT) Madras', aliases: ['IITM', 'IIT Madras'], city: 'Chennai', state: 'Tamil Nadu', student_strength: 11000 },
  { name: 'Indian Institute of Technology (IIT) Kanpur', aliases: ['IITK', 'IIT Kanpur'], city: 'Kanpur', state: 'Uttar Pradesh', student_strength: 9000 },
  { name: 'Indian Institute of Technology (IIT) Kharagpur', aliases: ['IITKGP', 'IIT Kharagpur'], city: 'Kharagpur', state: 'West Bengal', student_strength: 14000 },
  { name: 'Indian Institute of Technology (IIT) Roorkee', aliases: ['IITR', 'IIT Roorkee'], city: 'Roorkee', state: 'Uttarakhand', student_strength: 8500 },
  { name: 'Indian Institute of Technology (IIT) Guwahati', aliases: ['IITG', 'IIT Guwahati'], city: 'Guwahati', state: 'Assam', student_strength: 7800 },
  { name: 'Indian Institute of Technology (IIT) Hyderabad', aliases: ['IITH', 'IIT Hyderabad'], city: 'Sangareddy', state: 'Telangana', student_strength: 4500 },
  { name: 'Indian Institute of Technology (BHU) Varanasi', aliases: ['IIT BHU', 'IT BHU'], city: 'Varanasi', state: 'Uttar Pradesh', student_strength: 6500 },
  { name: 'Indian Institute of Technology (IIT) Indore', aliases: ['IITI', 'IIT Indore'], city: 'Indore', state: 'Madhya Pradesh', student_strength: 3000 },
  { name: 'Indian Institute of Technology (IIT) Gandhinagar', aliases: ['IITGN', 'IIT Gandhinagar'], city: 'Gandhinagar', state: 'Gujarat', student_strength: 2500 },
  { name: 'Indian Institute of Technology (IIT) Bhubaneswar', aliases: ['IITBBS', 'IIT Bhubaneswar'], city: 'Bhubaneswar', state: 'Odisha', student_strength: 2800 },
  { name: 'Indian Institute of Technology (IIT) Patna', aliases: ['IITP', 'IIT Patna'], city: 'Patna', state: 'Bihar', student_strength: 2600 },
  { name: 'Indian Institute of Technology (IIT) Ropar', aliases: ['IIT RPR', 'IIT Ropar'], city: 'Rupnagar', state: 'Punjab', student_strength: 2500 },
  { name: 'Indian Institute of Technology (IIT) Mandi', aliases: ['IIT Mandi'], city: 'Mandi', state: 'Himachal Pradesh', student_strength: 2000 },
  { name: 'Indian Institute of Technology (IIT) Jodhpur', aliases: ['IITJ', 'IIT Jodhpur'], city: 'Jodhpur', state: 'Rajasthan', student_strength: 2500 },
  { name: 'Indian Institute of Technology (IIT) Tirupati', aliases: ['IITTP', 'IIT Tirupati'], city: 'Tirupati', state: 'Andhra Pradesh', student_strength: 1800 },
  { name: 'Indian Institute of Technology (IIT) Palakkad', aliases: ['IIT Palakkad'], city: 'Palakkad', state: 'Kerala', student_strength: 1500 },
  { name: 'Indian Institute of Technology (IIT) Goa', aliases: ['IIT Goa'], city: 'Ponda', state: 'Goa', student_strength: 1200 },
  { name: 'Indian Institute of Technology (IIT) Dharwad', aliases: ['IIT Dharwad'], city: 'Dharwad', state: 'Karnataka', student_strength: 1400 },
  { name: 'Indian Institute of Technology (IIT) Bhilai', aliases: ['IIT Bhilai'], city: 'Bhilai', state: 'Chhattisgarh', student_strength: 1300 },
  { name: 'Indian Institute of Technology (IIT) Jammu', aliases: ['IIT Jammu'], city: 'Jammu', state: 'Jammu & Kashmir', student_strength: 1200 },
  { name: 'Indian Institute of Technology (Indian School of Mines) Dhanbad', aliases: ['IIT ISM', 'ISM Dhanbad'], city: 'Dhanbad', state: 'Jharkhand', student_strength: 8500 },

  // --- National Institutes of Technology (NITs) ---
  { name: 'National Institute of Technology (NIT) Warangal', aliases: ['NITW', 'NIT Warangal', 'REC Warangal'], city: 'Warangal', state: 'Telangana', student_strength: 6500 },
  { name: 'National Institute of Technology (NIT) Tiruchirappalli', aliases: ['NITT', 'NIT Trichy', 'REC Trichy'], city: 'Tiruchirappalli', state: 'Tamil Nadu', student_strength: 7000 },
  { name: 'National Institute of Technology Karnataka (NITK) Surathkal', aliases: ['NITK', 'NIT Surathkal', 'REC Surathkal'], city: 'Surathkal', state: 'Karnataka', student_strength: 6500 },
  { name: 'National Institute of Technology (NIT) Calicut', aliases: ['NITC', 'NIT Calicut', 'REC Calicut'], city: 'Kozhikode', state: 'Kerala', student_strength: 6000 },
  { name: 'National Institute of Technology (NIT) Rourkela', aliases: ['NITR', 'NIT Rourkela'], city: 'Rourkela', state: 'Odisha', student_strength: 6800 },
  { name: 'Visvesvaraya National Institute of Technology (VNIT) Nagpur', aliases: ['VNIT', 'VNIT Nagpur'], city: 'Nagpur', state: 'Maharashtra', student_strength: 5500 },
  { name: 'Malaviya National Institute of Technology (MNIT) Jaipur', aliases: ['MNIT', 'MNIT Jaipur'], city: 'Jaipur', state: 'Rajasthan', student_strength: 5500 },
  { name: 'Motilal Nehru National Institute of Technology (MNNIT) Allahabad', aliases: ['MNNIT', 'MNNIT Allahabad'], city: 'Prayagraj', state: 'Uttar Pradesh', student_strength: 5800 },
  { name: 'Maulana Azad National Institute of Technology (MANIT) Bhopal', aliases: ['MANIT', 'MANIT Bhopal'], city: 'Bhopal', state: 'Madhya Pradesh', student_strength: 5500 },
  { name: 'Sardar Vallabhbhai National Institute of Technology (SVNIT) Surat', aliases: ['SVNIT', 'SVNIT Surat'], city: 'Surat', state: 'Gujarat', student_strength: 5200 },
  { name: 'National Institute of Technology (NIT) Silchar', aliases: ['NITS', 'NIT Silchar'], city: 'Silchar', state: 'Assam', student_strength: 4200 },
  { name: 'National Institute of Technology (NIT) Durgapur', aliases: ['NITDGP', 'NIT Durgapur'], city: 'Durgapur', state: 'West Bengal', student_strength: 4500 },
  { name: 'National Institute of Technology (NIT) Hamirpur', aliases: ['NITH', 'NIT Hamirpur'], city: 'Hamirpur', state: 'Himachal Pradesh', student_strength: 4000 },
  { name: 'Dr. B. R. Ambedkar National Institute of Technology (NIT) Jalandhar', aliases: ['NITJ', 'NIT Jalandhar'], city: 'Jalandhar', state: 'Punjab', student_strength: 4800 },
  { name: 'National Institute of Technology (NIT) Kurukshetra', aliases: ['NITKKR', 'NIT Kurukshetra'], city: 'Kurukshetra', state: 'Haryana', student_strength: 5000 },
  { name: 'National Institute of Technology (NIT) Patna', aliases: ['NITP', 'NIT Patna'], city: 'Patna', state: 'Bihar', student_strength: 4000 },
  { name: 'National Institute of Technology (NIT) Raipur', aliases: ['NITRR', 'NIT Raipur'], city: 'Raipur', state: 'Chhattisgarh', student_strength: 4200 },
  { name: 'National Institute of Technology (NIT) Srinagar', aliases: ['NIT Srinagar'], city: 'Srinagar', state: 'Jammu & Kashmir', student_strength: 3500 },
  { name: 'National Institute of Technology (NIT) Agartala', aliases: ['NITA', 'NIT Agartala'], city: 'Agartala', state: 'Tripura', student_strength: 3800 },
  { name: 'National Institute of Technology (NIT) Meghalaya', aliases: ['NIT Meghalaya'], city: 'Shillong', state: 'Meghalaya', student_strength: 1500 },
  { name: 'National Institute of Technology (NIT) Nagaland', aliases: ['NIT Nagaland'], city: 'Dimapur', state: 'Nagaland', student_strength: 1200 },
  { name: 'National Institute of Technology (NIT) Goa', aliases: ['NIT Goa'], city: 'Ponda', state: 'Goa', student_strength: 1200 },
  { name: 'National Institute of Technology (NIT) Puducherry', aliases: ['NIT Puducherry'], city: 'Karaikal', state: 'Puducherry', student_strength: 1500 },
  { name: 'National Institute of Technology (NIT) Sikkim', aliases: ['NIT Sikkim'], city: 'Ravangla', state: 'Sikkim', student_strength: 1000 },
  { name: 'National Institute of Technology (NIT) Arunachal Pradesh', aliases: ['NIT Arunachal'], city: 'Yupia', state: 'Arunachal Pradesh', student_strength: 1200 },
  { name: 'National Institute of Technology (NIT) Mizoram', aliases: ['NIT Mizoram'], city: 'Aizawl', state: 'Mizoram', student_strength: 1000 },
  { name: 'National Institute of Technology (NIT) Manipur', aliases: ['NIT Manipur'], city: 'Imphal', state: 'Manipur', student_strength: 1100 },
  { name: 'National Institute of Technology (NIT) Delhi', aliases: ['NITD', 'NIT Delhi'], city: 'New Delhi', state: 'Delhi', student_strength: 2000 },
  { name: 'National Institute of Technology (NIT) Uttarakhand', aliases: ['NITUK', 'NIT Uttarakhand'], city: 'Srinagar', state: 'Uttarakhand', student_strength: 1500 },
  { name: 'National Institute of Technology (NIT) Andhra Pradesh', aliases: ['NIT AP', 'NIT Andhra Pradesh'], city: 'Tadepalligudem', state: 'Andhra Pradesh', student_strength: 3200 },
  { name: 'Indian Institute of Engineering Science and Technology (IIEST) Shibpur', aliases: ['IIEST', 'IIEST Shibpur', 'BESU'], city: 'Howrah', state: 'West Bengal', student_strength: 4500 },

  // --- Indian Institutes of Information Technology (IIITs) ---
  { name: 'International Institute of Information Technology (IIIT) Hyderabad', aliases: ['IIITH', 'IIIT Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 2200 },
  { name: 'International Institute of Information Technology (IIIT) Bangalore', aliases: ['IIITB', 'IIIT Bangalore'], city: 'Bengaluru', state: 'Karnataka', student_strength: 1800 },
  { name: 'Indraprastha Institute of Information Technology (IIIT) Delhi', aliases: ['IIITD', 'IIIT Delhi'], city: 'New Delhi', state: 'Delhi', student_strength: 2800 },
  { name: 'Indian Institute of Information Technology (IIIT) Allahabad', aliases: ['IIITA', 'IIIT Allahabad'], city: 'Prayagraj', state: 'Uttar Pradesh', student_strength: 3200 },
  { name: 'Indian Institute of Information Technology (IIIT) Sri City', aliases: ['IIITS', 'IIIT Sri City'], city: 'Sri City', state: 'Andhra Pradesh', student_strength: 1600 },
  { name: 'Indian Institute of Information Technology Design and Manufacturing (IIITDM) Kurnool', aliases: ['IIITDM Kurnool', 'IIIT Kurnool'], city: 'Kurnool', state: 'Andhra Pradesh', student_strength: 1200 },
  { name: 'Indian Institute of Information Technology, Design and Manufacturing (IIITDM) Kancheepuram', aliases: ['IIITDM Kancheepuram', 'IIIT Chennai'], city: 'Chennai', state: 'Tamil Nadu', student_strength: 2200 },
  { name: 'Atal Bihari Vajpayee Indian Institute of Information Technology and Management (ABV-IIITM) Gwalior', aliases: ['IIITM Gwalior'], city: 'Gwalior', state: 'Madhya Pradesh', student_strength: 2000 },
  { name: 'Indian Institute of Information Technology Design and Manufacturing (IIITDM) Jabalpur', aliases: ['IIITDM Jabalpur'], city: 'Jabalpur', state: 'Madhya Pradesh', student_strength: 2200 },
  { name: 'Indian Institute of Information Technology (IIIT) Pune', aliases: ['IIITP', 'IIIT Pune'], city: 'Pune', state: 'Maharashtra', student_strength: 1400 },
  { name: 'Indian Institute of Information Technology (IIIT) Nagpur', aliases: ['IIITN', 'IIIT Nagpur'], city: 'Nagpur', state: 'Maharashtra', student_strength: 1500 },
  { name: 'Indian Institute of Information Technology (IIIT) Lucknow', aliases: ['IIITL', 'IIIT Lucknow'], city: 'Lucknow', state: 'Uttar Pradesh', student_strength: 1500 },
  { name: 'Indian Institute of Information Technology (IIIT) Vadodara', aliases: ['IIITV', 'IIIT Vadodara'], city: 'Gandhinagar', state: 'Gujarat', student_strength: 1200 },
  { name: 'Indian Institute of Information Technology (IIIT) Kota', aliases: ['IIIT Kota'], city: 'Kota', state: 'Rajasthan', student_strength: 1100 },
  { name: 'Indian Institute of Information Technology (IIIT) Guwahati', aliases: ['IIITG', 'IIIT Guwahati'], city: 'Guwahati', state: 'Assam', student_strength: 1200 },
  { name: 'Indian Institute of Information Technology (IIIT) Dharwad', aliases: ['IIIT Dharwad'], city: 'Dharwad', state: 'Karnataka', student_strength: 1200 },
  { name: 'Indian Institute of Information Technology (IIIT) Bhopal', aliases: ['IIIT Bhopal'], city: 'Bhopal', state: 'Madhya Pradesh', student_strength: 1200 },
  { name: 'Indian Institute of Information Technology (IIIT) Surat', aliases: ['IIIT Surat'], city: 'Surat', state: 'Gujarat', student_strength: 1100 },
  { name: 'Indian Institute of Information Technology (IIIT) Raichur', aliases: ['IIIT Raichur'], city: 'Raichur', state: 'Karnataka', student_strength: 800 },

  // --- BITS Pilani Campuses ---
  { name: 'Birla Institute of Technology and Science (BITS) Pilani', aliases: ['BITS Pilani', 'BITS'], city: 'Pilani', state: 'Rajasthan', student_strength: 5000 },
  { name: 'Birla Institute of Technology and Science (BITS) Pilani - Hyderabad Campus', aliases: ['BITS Hyderabad', 'BPHC'], city: 'Hyderabad', state: 'Telangana', student_strength: 4500 },
  { name: 'Birla Institute of Technology and Science (BITS) Pilani - Goa Campus', aliases: ['BITS Goa', 'BPGC'], city: 'Zuarinagar', state: 'Goa', student_strength: 4000 },

  // --- IISc & IISERs ---
  { name: 'Indian Institute of Science (IISc)', aliases: ['IISc', 'IISc Bengaluru'], city: 'Bengaluru', state: 'Karnataka', student_strength: 4500 },
  { name: 'Indian Institute of Science Education and Research (IISER) Tirupati', aliases: ['IISER Tirupati'], city: 'Tirupati', state: 'Andhra Pradesh', student_strength: 1200 },
  { name: 'Indian Institute of Science Education and Research (IISER) Pune', aliases: ['IISER Pune'], city: 'Pune', state: 'Maharashtra', student_strength: 1800 },
  { name: 'Indian Institute of Science Education and Research (IISER) Kolkata', aliases: ['IISER Kolkata'], city: 'Mohanpur', state: 'West Bengal', student_strength: 1600 },
  { name: 'Indian Institute of Science Education and Research (IISER) Mohali', aliases: ['IISER Mohali'], city: 'Mohali', state: 'Punjab', student_strength: 1500 },
  { name: 'Indian Institute of Science Education and Research (IISER) Bhopal', aliases: ['IISER Bhopal'], city: 'Bhopal', state: 'Madhya Pradesh', student_strength: 1600 },
  { name: 'Indian Institute of Science Education and Research (IISER) Thiruvananthapuram', aliases: ['IISER TVM'], city: 'Thiruvananthapuram', state: 'Kerala', student_strength: 1400 },
  { name: 'Indian Institute of Science Education and Research (IISER) Berhampur', aliases: ['IISER Berhampur'], city: 'Berhampur', state: 'Odisha', student_strength: 1000 },

  // --- Premier Central & State Universities ---
  { name: 'University of Hyderabad (UoH / HCU)', aliases: ['HCU', 'UoH', 'Hyderabad Central University'], city: 'Hyderabad', state: 'Telangana', student_strength: 5500 },
  { name: 'Osmania University (OU)', aliases: ['OU', 'Osmania'], city: 'Hyderabad', state: 'Telangana', student_strength: 18000 },
  { name: 'University College of Engineering, Osmania University (UCEOU)', aliases: ['OU Engineering', 'UCEOU'], city: 'Hyderabad', state: 'Telangana', student_strength: 3500 },
  { name: 'JNTUH University College of Engineering Hyderabad', aliases: ['JNTUH', 'JNTU Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 6000 },
  { name: 'Jawaharlal Nehru Technological University (JNTU) Kakinada', aliases: ['JNTUK', 'JNTU Kakinada'], city: 'Kakinada', state: 'Andhra Pradesh', student_strength: 6500 },
  { name: 'JNTUK University College of Engineering Narasaraopet', aliases: ['JNTUK Narasaraopet', 'JNTU Narasaraopet'], city: 'Narasaraopet', state: 'Andhra Pradesh', student_strength: 2200 },
  { name: 'JNTUK University College of Engineering Vizianagaram', aliases: ['JNTUK Vizianagaram'], city: 'Vizianagaram', state: 'Andhra Pradesh', student_strength: 2500 },
  { name: 'Jawaharlal Nehru Technological University (JNTU) Anantapur', aliases: ['JNTUA', 'JNTU Anantapur'], city: 'Anantapur', state: 'Andhra Pradesh', student_strength: 5500 },
  { name: 'JNTUA College of Engineering Pulivendula', aliases: ['JNTUA Pulivendula'], city: 'Pulivendula', state: 'Andhra Pradesh', student_strength: 2000 },
  { name: 'Andhra University College of Engineering (AUCE)', aliases: ['AU', 'Andhra University', 'AUCE'], city: 'Visakhapatnam', state: 'Andhra Pradesh', student_strength: 7500 },
  { name: 'Sri Venkateswara University College of Engineering (SVUCE)', aliases: ['SVU', 'SVUCE', 'SV University'], city: 'Tirupati', state: 'Andhra Pradesh', student_strength: 4500 },
  { name: 'Kakatiya University', aliases: ['KU', 'Kakatiya Univ'], city: 'Warangal', state: 'Telangana', student_strength: 8000 },
  { name: 'Acharya Nagarjuna University (ANU)', aliases: ['ANU', 'Nagarjuna University'], city: 'Guntur', state: 'Andhra Pradesh', student_strength: 8500 },
  { name: 'University of Delhi (DU)', aliases: ['DU', 'Delhi University'], city: 'New Delhi', state: 'Delhi', student_strength: 35000 },
  { name: 'Jawaharlal Nehru University (JNU)', aliases: ['JNU'], city: 'New Delhi', state: 'Delhi', student_strength: 9000 },
  { name: 'Banaras Hindu University (BHU)', aliases: ['BHU'], city: 'Varanasi', state: 'Uttar Pradesh', student_strength: 30000 },
  { name: 'Aligarh Muslim University (AMU)', aliases: ['AMU'], city: 'Aligarh', state: 'Uttar Pradesh', student_strength: 28000 },
  { name: 'Anna University (CEG Campus)', aliases: ['Anna University', 'CEG'], city: 'Chennai', state: 'Tamil Nadu', student_strength: 14000 },

  // --- Deemed & Prominent Private Universities ---
  { name: "Vignan's Foundation for Science, Technology and Research (VFSTR)", aliases: ['VFSTR', 'Vignan University', 'Vignan Guntur'], city: 'Vadlamudi', state: 'Andhra Pradesh', student_strength: 9500 },
  { name: 'Koneru Lakshmaiah Education Foundation (KL Deemed to be University)', aliases: ['KL University', 'KLEF', 'KLU'], city: 'Vaddeswaram', state: 'Andhra Pradesh', student_strength: 16000 },
  { name: 'K L University - Hyderabad Campus', aliases: ['KL Hyderabad', 'KLU Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 4000 },
  { name: 'SRM University AP', aliases: ['SRM AP', 'SRM Amaravati'], city: 'Amaravati', state: 'Andhra Pradesh', student_strength: 8500 },
  { name: 'Vellore Institute of Technology (VIT-AP University)', aliases: ['VIT AP', 'VIT-AP', 'VIT Amaravati'], city: 'Amaravati', state: 'Andhra Pradesh', student_strength: 14000 },
  { name: 'Amrita Vishwa Vidyapeetham - Amaravati Campus', aliases: ['Amrita Amaravati', 'Amrita AP'], city: 'Amaravati', state: 'Andhra Pradesh', student_strength: 3500 },
  { name: 'GITAM (Deemed to be University) - Visakhapatnam', aliases: ['GITAM', 'GITAM Vizag'], city: 'Visakhapatnam', state: 'Andhra Pradesh', student_strength: 15000 },
  { name: 'GITAM (Deemed to be University) - Hyderabad Campus', aliases: ['GITAM Hyderabad', 'GITAM Hyd'], city: 'Hyderabad', state: 'Telangana', student_strength: 7000 },
  { name: 'GITAM (Deemed to be University) - Bengaluru Campus', aliases: ['GITAM Bengaluru'], city: 'Bengaluru', state: 'Karnataka', student_strength: 4500 },
  { name: 'Vellore Institute of Technology (VIT Vellore)', aliases: ['VIT', 'VIT Vellore'], city: 'Vellore', state: 'Tamil Nadu', student_strength: 35000 },
  { name: 'Vellore Institute of Technology (VIT Chennai)', aliases: ['VIT Chennai'], city: 'Chennai', state: 'Tamil Nadu', student_strength: 12000 },
  { name: 'SRM Institute of Science and Technology (SRMIST)', aliases: ['SRM', 'SRM Chennai', 'SRMIST'], city: 'Kattankulathur', state: 'Tamil Nadu', student_strength: 38000 },
  { name: 'Amrita Vishwa Vidyapeetham - Coimbatore Campus', aliases: ['Amrita Coimbatore'], city: 'Coimbatore', state: 'Tamil Nadu', student_strength: 12000 },
  { name: 'Manipal Academy of Higher Education (MAHE)', aliases: ['Manipal', 'MAHE'], city: 'Manipal', state: 'Karnataka', student_strength: 28000 },
  { name: 'Thapar Institute of Engineering and Technology', aliases: ['Thapar', 'TIET'], city: 'Patiala', state: 'Punjab', student_strength: 11000 },
  { name: 'Shiv Nadar University (SNU)', aliases: ['SNU', 'Shiv Nadar'], city: 'Greater Noida', state: 'Uttar Pradesh', student_strength: 3500 },
  { name: 'Ashoka University', aliases: ['Ashoka'], city: 'Sonipat', state: 'Haryana', student_strength: 3000 },
  { name: 'Plaksha University', aliases: ['Plaksha'], city: 'Mohali', state: 'Punjab', student_strength: 1500 },
  { name: 'Bennett University', aliases: ['Bennett'], city: 'Greater Noida', state: 'Uttar Pradesh', student_strength: 5000 },
  { name: 'Symbiosis International University', aliases: ['Symbiosis', 'SIU'], city: 'Pune', state: 'Maharashtra', student_strength: 18000 },
  { name: 'Christ (Deemed to be University)', aliases: ['Christ University'], city: 'Bengaluru', state: 'Karnataka', student_strength: 24000 },
  { name: 'SASTRA Deemed University', aliases: ['SASTRA', 'SASTRA Thanjavur'], city: 'Thanjavur', state: 'Tamil Nadu', student_strength: 12000 },
  { name: 'Kalinga Institute of Industrial Technology (KIIT)', aliases: ['KIIT', 'KIIT Bhubaneswar'], city: 'Bhubaneswar', state: 'Odisha', student_strength: 28000 },
  { name: 'Siksha O Anusandhan (SOA)', aliases: ['SOA', 'ITER'], city: 'Bhubaneswar', state: 'Odisha', student_strength: 16000 },

  // --- Top Autonomous & Engineering Colleges in Andhra Pradesh ---
  { name: 'R.V.R. & J.C. College of Engineering (RVRJC)', aliases: ['RVRJC', 'RVR', 'RVR & JC'], city: 'Guntur', state: 'Andhra Pradesh', student_strength: 5500 },
  { name: 'Velagapudi Ramakrishna Siddhartha Engineering College (VRSEC)', aliases: ['VRSEC', 'Siddhartha Engineering'], city: 'Vijayawada', state: 'Andhra Pradesh', student_strength: 5500 },
  { name: 'Prasad V. Potluri Siddhartha Institute of Technology (PVPSIT)', aliases: ['PVPSIT', 'PVP Siddhartha'], city: 'Vijayawada', state: 'Andhra Pradesh', student_strength: 4200 },
  { name: 'Bapatla Engineering College (BEC)', aliases: ['BEC', 'Bapatla Engg'], city: 'Bapatla', state: 'Andhra Pradesh', student_strength: 3800 },
  { name: "Bapatla Women's Engineering College", aliases: ['BWEC'], city: 'Bapatla', state: 'Andhra Pradesh', student_strength: 1800 },
  { name: 'Vasireddy Venkatadri Institute of Technology (VVIT)', aliases: ['VVIT', 'VVIT Nambur'], city: 'Guntur', state: 'Andhra Pradesh', student_strength: 4800 },
  { name: 'Narasaraopeta Engineering College (NEC)', aliases: ['NEC', 'Narasaraopet Engg'], city: 'Narasaraopet', state: 'Andhra Pradesh', student_strength: 3500 },
  { name: 'Andhra Loyola Institute of Engineering and Technology (ALIET)', aliases: ['ALIET', 'Loyola Tech'], city: 'Vijayawada', state: 'Andhra Pradesh', student_strength: 2200 },
  { name: 'Andhra Loyola College (ALC)', aliases: ['ALC', 'Loyola Vijayawada'], city: 'Vijayawada', state: 'Andhra Pradesh', student_strength: 4000 },
  { name: 'Guntur Engineering College (GEC)', aliases: ['GEC Guntur'], city: 'Guntur', state: 'Andhra Pradesh', student_strength: 1800 },
  { name: 'KKR & KSR Institute of Technology and Sciences (KITS Guntur)', aliases: ['KITS Guntur', 'KITS Vinjanampadu'], city: 'Guntur', state: 'Andhra Pradesh', student_strength: 3200 },
  { name: 'Kallam Haranadhareddy Institute of Technology (KHIT)', aliases: ['KHIT'], city: 'Guntur', state: 'Andhra Pradesh', student_strength: 2800 },
  { name: "Malineni Perumallu Educational Society's Group of Institutions", aliases: ['Malineni Guntur'], city: 'Guntur', state: 'Andhra Pradesh', student_strength: 2200 },
  { name: 'Tirumala Engineering College', aliases: ['TEC Narasaraopet'], city: 'Narasaraopet', state: 'Andhra Pradesh', student_strength: 2400 },
  { name: 'Gayatri Vidya Parishad College of Engineering (GVPCE)', aliases: ['GVP', 'GVPCE', 'Gayatri Vizag'], city: 'Visakhapatnam', state: 'Andhra Pradesh', student_strength: 5200 },
  { name: "Gayatri Vidya Parishad College of Engineering for Women", aliases: ['GVPW'], city: 'Visakhapatnam', state: 'Andhra Pradesh', student_strength: 2000 },
  { name: 'GMR Institute of Technology (GMRIT)', aliases: ['GMRIT', 'GMR Rajam'], city: 'Rajam', state: 'Andhra Pradesh', student_strength: 4000 },
  { name: 'Sagi Rama Krishnam Raju Engineering College (SRKR)', aliases: ['SRKR', 'SRKR Bhimavaram'], city: 'Bhimavaram', state: 'Andhra Pradesh', student_strength: 5500 },
  { name: 'Shri Vishnu Engineering College for Women (SVECW)', aliases: ['SVECW', 'Vishnu Women Bhimavaram'], city: 'Bhimavaram', state: 'Andhra Pradesh', student_strength: 4200 },
  { name: 'Vishnu Institute of Technology (VITB)', aliases: ['VIT Bhimavaram', 'VITB'], city: 'Bhimavaram', state: 'Andhra Pradesh', student_strength: 4000 },
  { name: 'Pragati Engineering College', aliases: ['Pragati Surampalem'], city: 'Surampalem', state: 'Andhra Pradesh', student_strength: 4200 },
  { name: 'Aditya Engineering College', aliases: ['AEC Surampalem', 'Aditya'], city: 'Surampalem', state: 'Andhra Pradesh', student_strength: 5000 },
  { name: 'Aditya College of Engineering and Technology', aliases: ['ACET Surampalem'], city: 'Surampalem', state: 'Andhra Pradesh', student_strength: 3500 },
  { name: 'Maharaj Vijayaram Gajapathi Raj College of Engineering (MVGR)', aliases: ['MVGR', 'MVGR Vizianagaram'], city: 'Vizianagaram', state: 'Andhra Pradesh', student_strength: 4200 },
  { name: 'Anil Neerukonda Institute of Technology and Sciences (ANITS)', aliases: ['ANITS', 'ANITS Vizag'], city: 'Visakhapatnam', state: 'Andhra Pradesh', student_strength: 4500 },
  { name: 'Godavari Institute of Engineering and Technology (GIET)', aliases: ['GIET Rajahmundry'], city: 'Rajahmundry', state: 'Andhra Pradesh', student_strength: 4500 },
  { name: 'G. Pulla Reddy Engineering College (GPREC)', aliases: ['GPREC Kurnool'], city: 'Kurnool', state: 'Andhra Pradesh', student_strength: 4000 },
  { name: 'G. Pullaiah College of Engineering and Technology', aliases: ['GPCET Kurnool'], city: 'Kurnool', state: 'Andhra Pradesh', student_strength: 2800 },
  { name: 'Rajeev Gandhi Memorial College of Engineering and Technology (RGMCET)', aliases: ['RGMCET Nandyal'], city: 'Nandyal', state: 'Andhra Pradesh', student_strength: 4200 },
  { name: 'Santhiram Engineering College', aliases: ['SREC Nandyal'], city: 'Nandyal', state: 'Andhra Pradesh', student_strength: 2200 },
  { name: 'Madanapalle Institute of Technology and Science (MITS)', aliases: ['MITS Madanapalle'], city: 'Madanapalle', state: 'Andhra Pradesh', student_strength: 4500 },
  { name: 'Sree Vidyanikethan Engineering College (Mohan Babu University)', aliases: ['SVEC Tirupati', 'MBU Tirupati'], city: 'Tirupati', state: 'Andhra Pradesh', student_strength: 6500 },
  { name: 'Sri Venkateswara College of Engineering (SVCE Tirupati)', aliases: ['SVCE Tirupati'], city: 'Tirupati', state: 'Andhra Pradesh', student_strength: 3200 },
  { name: 'Annamacharya Institute of Technology and Sciences (AITS Rajampet)', aliases: ['AITS Rajampet'], city: 'Rajampet', state: 'Andhra Pradesh', student_strength: 4000 },
  { name: 'Annamacharya Institute of Technology and Sciences (AITS Tirupati)', aliases: ['AITS Tirupati'], city: 'Tirupati', state: 'Andhra Pradesh', student_strength: 2800 },
  { name: 'QIS College of Engineering and Technology', aliases: ['QIS Ongole'], city: 'Ongole', state: 'Andhra Pradesh', student_strength: 3800 },
  { name: 'PACE Institute of Technology and Sciences', aliases: ['PACE Ongole'], city: 'Ongole', state: 'Andhra Pradesh', student_strength: 3200 },
  { name: "St. Ann's College of Engineering and Technology", aliases: ['St Anns Chirala'], city: 'Chirala', state: 'Andhra Pradesh', student_strength: 2800 },
  { name: 'Chirala Engineering College', aliases: ['CEC Chirala'], city: 'Chirala', state: 'Andhra Pradesh', student_strength: 2200 },
  { name: 'Lakireddy Bali Reddy College of Engineering (LBRCE)', aliases: ['LBRCE Mylavaram'], city: 'Mylavaram', state: 'Andhra Pradesh', student_strength: 4200 },
  { name: 'Dhanekula Institute of Engineering and Technology', aliases: ['DIET Ganguru'], city: 'Vijayawada', state: 'Andhra Pradesh', student_strength: 2800 },
  { name: 'DVR & Dr. HS MIC College of Technology', aliases: ['MIC Tech'], city: 'Kanchikacherla', state: 'Andhra Pradesh', student_strength: 3200 },
  { name: 'Seshadri Rao Gudlavalleru Engineering College', aliases: ['GEC Gudlavalleru', 'SRGEC'], city: 'Gudlavalleru', state: 'Andhra Pradesh', student_strength: 4500 },
  { name: 'Swarnandhra College of Engineering and Technology', aliases: ['Swarnandhra Narsapur'], city: 'Narsapur', state: 'Andhra Pradesh', student_strength: 3200 },
  { name: 'BVC Engineering College', aliases: ['BVC Odalarevu'], city: 'Odalarevu', state: 'Andhra Pradesh', student_strength: 2500 },
  { name: 'Raghu Engineering College', aliases: ['Raghu Vizag'], city: 'Visakhapatnam', state: 'Andhra Pradesh', student_strength: 3800 },
  { name: "Vignan's Institute of Information Technology (VIIT)", aliases: ['VIIT Duvvada', 'Vignan Vizag'], city: 'Visakhapatnam', state: 'Andhra Pradesh', student_strength: 4500 },
  { name: "Vignan's Lara Institute of Technology & Science", aliases: ['Vignan Lara'], city: 'Vadlamudi', state: 'Andhra Pradesh', student_strength: 3500 },
  { name: "Vignan's Nirula Institute of Technology and Science for Women", aliases: ['Vignan Nirula'], city: 'Guntur', state: 'Andhra Pradesh', student_strength: 2800 },
  { name: 'NRI Institute of Technology', aliases: ['NRI Tech Agiripalli'], city: 'Agiripalli', state: 'Andhra Pradesh', student_strength: 3500 },
  { name: 'Usha Rama College of Engineering and Technology', aliases: ['Usha Rama Telaprolu'], city: 'Telaprolu', state: 'Andhra Pradesh', student_strength: 2500 },
  { name: 'Sir C.R. Reddy College of Engineering', aliases: ['CR Reddy Eluru'], city: 'Eluru', state: 'Andhra Pradesh', student_strength: 3500 },
  { name: 'NBKR Institute of Science and Technology', aliases: ['NBKRIST Vidyanagar'], city: 'Vidyanagar', state: 'Andhra Pradesh', student_strength: 3200 },

  // --- Top Autonomous & Engineering Colleges in Telangana ---
  { name: 'Chaitanya Bharathi Institute of Technology (CBIT)', aliases: ['CBIT', 'CBIT Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 5500 },
  { name: 'Vasavi College of Engineering', aliases: ['VCE', 'Vasavi Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 4500 },
  { name: 'VNR Vignana Jyothi Institute of Engineering and Technology (VNR VJIET)', aliases: ['VNR', 'VNR VJIET', 'Vignana Jyothi'], city: 'Hyderabad', state: 'Telangana', student_strength: 5800 },
  { name: 'Gokaraju Rangaraju Institute of Engineering and Technology (GRIET)', aliases: ['GRIET', 'Gokaraju Rangaraju'], city: 'Hyderabad', state: 'Telangana', student_strength: 5000 },
  { name: 'Keshav Memorial Institute of Technology (KMIT)', aliases: ['KMIT', 'KMIT Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 3200 },
  { name: 'Neil Gogte Institute of Technology (NGIT)', aliases: ['NGIT Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 2500 },
  { name: 'Keshav Memorial Engineering College (KMEC)', aliases: ['KMEC'], city: 'Hyderabad', state: 'Telangana', student_strength: 2000 },
  { name: 'B.V. Raju Institute of Technology (BVRIT)', aliases: ['BVRIT Narsapur'], city: 'Narsapur', state: 'Telangana', student_strength: 5200 },
  { name: "BVRIT Hyderabad College of Engineering for Women", aliases: ['BVRIT Women Bachupally'], city: 'Hyderabad', state: 'Telangana', student_strength: 3200 },
  { name: 'Muffakham Jah College of Engineering and Technology (MJCET)', aliases: ['MJCET', 'Muffakham Jah'], city: 'Hyderabad', state: 'Telangana', student_strength: 4200 },
  { name: 'Deccan College of Engineering and Technology', aliases: ['Deccan Engg'], city: 'Hyderabad', state: 'Telangana', student_strength: 3000 },
  { name: 'Sreenidhi Institute of Science and Technology (SNIST)', aliases: ['SNIST', 'Sreenidhi'], city: 'Hyderabad', state: 'Telangana', student_strength: 5800 },
  { name: 'CMR College of Engineering & Technology (CMRCET)', aliases: ['CMRCET', 'CMR Kandlakoya'], city: 'Hyderabad', state: 'Telangana', student_strength: 4500 },
  { name: 'CMR Institute of Technology (CMRIT Hyderabad)', aliases: ['CMRIT Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 3800 },
  { name: 'CMR Technical Campus (CMRTC)', aliases: ['CMRTC'], city: 'Hyderabad', state: 'Telangana', student_strength: 3500 },
  { name: 'CMR Engineering College (CMREC)', aliases: ['CMREC'], city: 'Hyderabad', state: 'Telangana', student_strength: 3500 },
  { name: 'CVR College of Engineering', aliases: ['CVR', 'CVR Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 4800 },
  { name: 'Vardhaman College of Engineering', aliases: ['Vardhaman', 'VCE Shamshabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 4500 },
  { name: 'Mahatma Gandhi Institute of Technology (MGIT)', aliases: ['MGIT', 'MGIT Gandipet'], city: 'Hyderabad', state: 'Telangana', student_strength: 4200 },
  { name: 'Kakatiya Institute of Technology and Science (KITS Warangal)', aliases: ['KITS Warangal'], city: 'Warangal', state: 'Telangana', student_strength: 4500 },
  { name: 'Malla Reddy College of Engineering and Technology (MRCET)', aliases: ['MRCET Maisammaguda'], city: 'Hyderabad', state: 'Telangana', student_strength: 4500 },
  { name: 'Malla Reddy Engineering College (MREC)', aliases: ['MREC'], city: 'Hyderabad', state: 'Telangana', student_strength: 4500 },
  { name: 'Malla Reddy University', aliases: ['MRU Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 6000 },
  { name: 'Anurag University', aliases: ['Anurag', 'CVSR'], city: 'Hyderabad', state: 'Telangana', student_strength: 6500 },
  { name: 'Institute of Aeronautical Engineering (IARE)', aliases: ['IARE Dundigal'], city: 'Hyderabad', state: 'Telangana', student_strength: 4200 },
  { name: 'MLR Institute of Technology (MLRIT)', aliases: ['MLRIT Dundigal'], city: 'Hyderabad', state: 'Telangana', student_strength: 3800 },
  { name: 'G. Narayanamma Institute of Technology and Science (GNITS) for Women', aliases: ['GNITS', 'Narayanamma'], city: 'Hyderabad', state: 'Telangana', student_strength: 3800 },
  { name: 'Stanley College of Engineering and Technology for Women', aliases: ['Stanley Women'], city: 'Hyderabad', state: 'Telangana', student_strength: 2800 },
  { name: 'Bhojreddy Engineering College for Women', aliases: ['Bhojreddy Women'], city: 'Hyderabad', state: 'Telangana', student_strength: 2500 },
  { name: 'Geethanjali College of Engineering and Technology', aliases: ['Geethanjali Keesara'], city: 'Hyderabad', state: 'Telangana', student_strength: 3800 },
  { name: 'Guru Nanak Institutions Technical Campus (GNITC)', aliases: ['GNITC Ibrahimpatnam'], city: 'Hyderabad', state: 'Telangana', student_strength: 4500 },
  { name: 'Guru Nanak Institute of Technology (GNIT Hyderabad)', aliases: ['GNIT Hyderabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 3500 },
  { name: 'JB Institute of Engineering and Technology (JBIET)', aliases: ['JBIET Moinabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 3500 },
  { name: 'Matrusri Engineering College', aliases: ['Matrusri Saidabad'], city: 'Hyderabad', state: 'Telangana', student_strength: 2500 },
  { name: 'Methodist College of Engineering and Technology', aliases: ['Methodist Abids'], city: 'Hyderabad', state: 'Telangana', student_strength: 2400 },
  { name: 'ACE Engineering College', aliases: ['ACE Ghatkesar'], city: 'Hyderabad', state: 'Telangana', student_strength: 2500 },
  { name: 'Bharat Institute of Engineering and Technology (BIET)', aliases: ['BIET Ibrahimpatnam'], city: 'Hyderabad', state: 'Telangana', student_strength: 3000 },
  { name: 'SR University', aliases: ['SR University Warangal', 'SREC Warangal'], city: 'Warangal', state: 'Telangana', student_strength: 4500 },

  // --- Top Engineering Institutions Nationwide ---
  { name: 'College of Engineering, Pune (COEP Technological University)', aliases: ['COEP', 'COEP Pune'], city: 'Pune', state: 'Maharashtra', student_strength: 4800 },
  { name: 'Veermata Jijabai Technological Institute (VJTI)', aliases: ['VJTI', 'VJTI Mumbai'], city: 'Mumbai', state: 'Maharashtra', student_strength: 4200 },
  { name: 'Sardar Patel Institute of Technology (SPIT)', aliases: ['SPIT Mumbai'], city: 'Mumbai', state: 'Maharashtra', student_strength: 2200 },
  { name: 'Pune Institute of Computer Technology (PICT)', aliases: ['PICT Pune'], city: 'Pune', state: 'Maharashtra', student_strength: 3200 },
  { name: 'Vishwakarma Institute of Technology (VIT Pune)', aliases: ['VIT Pune'], city: 'Pune', state: 'Maharashtra', student_strength: 4500 },
  { name: 'RV College of Engineering (RVCE)', aliases: ['RVCE', 'RV College'], city: 'Bengaluru', state: 'Karnataka', student_strength: 5500 },
  { name: 'BMS College of Engineering (BMSCE)', aliases: ['BMSCE', 'BMS College'], city: 'Bengaluru', state: 'Karnataka', student_strength: 5500 },
  { name: 'M.S. Ramaiah Institute of Technology (MSRIT)', aliases: ['MSRIT', 'Ramaiah Tech'], city: 'Bengaluru', state: 'Karnataka', student_strength: 5800 },
  { name: 'PES University (Ring Road Campus)', aliases: ['PESU', 'PES University'], city: 'Bengaluru', state: 'Karnataka', student_strength: 12000 },
  { name: 'PSG College of Technology', aliases: ['PSG Tech', 'PSG Coimbatore'], city: 'Coimbatore', state: 'Tamil Nadu', student_strength: 8500 },
  { name: 'SSN College of Engineering', aliases: ['SSN', 'SSN Chennai'], city: 'Chennai', state: 'Tamil Nadu', student_strength: 4500 },
  { name: 'Thiagarajar College of Engineering (TCE)', aliases: ['TCE Madurai'], city: 'Madurai', state: 'Tamil Nadu', student_strength: 4800 },
  { name: 'Coimbatore Institute of Technology (CIT Coimbatore)', aliases: ['CIT Coimbatore'], city: 'Coimbatore', state: 'Tamil Nadu', student_strength: 4200 },
  { name: 'Delhi Technological University (DTU)', aliases: ['DTU', 'DCE'], city: 'New Delhi', state: 'Delhi', student_strength: 14000 },
  { name: 'Netaji Subhas University of Technology (NSUT)', aliases: ['NSUT', 'NSIT'], city: 'New Delhi', state: 'Delhi', student_strength: 9500 },
  { name: 'Indira Gandhi Delhi Technical University for Women (IGDTUW)', aliases: ['IGDTUW'], city: 'New Delhi', state: 'Delhi', student_strength: 4200 },
  { name: 'Jadavpur University (Faculty of Engineering and Technology)', aliases: ['Jadavpur Engineering', 'JU'], city: 'Kolkata', state: 'West Bengal', student_strength: 6500 },
  { name: 'Heritage Institute of Technology', aliases: ['HIT Kolkata'], city: 'Kolkata', state: 'West Bengal', student_strength: 4500 },
];

export function isGenericHead(head) {
  const norm = head.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const words = norm.split(' ');
  const genericWords = new Set([
    'university', 'college', 'colleges', 'institute', 'institutes', 'institution', 'institutions',
    'of', 'and', 'for', 'in', 'the', 'to', 'at',
    'government', 'govt', 'state', 'central', 'national',
    'engineering', 'technology', 'tech', 'engg', 'science', 'sciences',
    'arts', 'commerce', 'management', 'studies', 'education',
    'pharmacy', 'nursing', 'medical', 'applied', 'polytechnic', 'degree',
    'law', 'general', 'advanced', 'research'
  ]);
  return words.length > 0 && words.every((w) => genericWords.has(w));
}

export function cleanInstituteBaseName(name) {
  if (!name) return '';
  let s = name.trim();
  s = s.replace(/^\d{2,}\s+/g, '');

  if (s.includes(',')) {
    const parts = s.split(',');
    const head = parts[0].trim();
    if (isGenericHead(head) || /^(?:indian institute of technology|national institute of technology|indian institute of information technology|iit|nit|iiit|iiser|aiims|iim|central university of)$/i.test(head)) {
      s = head + ' ' + (parts[1] || '').trim();
    } else if (head.length >= 6) {
      s = head;
    }
  }

  s = s.replace(/\s*\([^)]*\)/g, ' ');
  s = s.replace(/\s*\[[^\]]*\]/g, ' ');
  s = s.toLowerCase();
  s = s.replace(/&/g, ' and ');
  s = s.replace(/\bengg\b/g, 'engineering');
  s = s.replace(/\btech\b/g, 'technology');
  s = s.replace(/\binst\b/g, 'institute');
  s = s.replace(/\buniv\b/g, 'university');
  s = s.replace(/\bcoll\b/g, 'college');
  s = s.replace(/\bwomens\b/g, 'women');
  s = s.replace(/\bwomen's\b/g, 'women');
  s = s.replace(/[.,/#!$%^*;:{}=\-_`~'"]/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

export function extractCampusBranch(name) {
  const s = name.toLowerCase();
  const campusMatch = s.match(/\b(hyderabad|goa|bengaluru|bangalore|amaravati|coimbatore|delhi|mumbai|pune|kolkata|jaipur|lucknow|patna)\s+campus\b/);
  if (campusMatch) return campusMatch[1];

  const parenMatch = s.match(/\((?:vit|srm|amrita|bits|iit|nit|iiit)\s+([a-z]+)\)/);
  if (parenMatch) return parenMatch[1];

  if (s.includes('vellore institute of technology')) {
    if (s.includes('chennai')) return 'chennai';
    if (s.includes('amaravati') || s.includes('vit-ap') || /\bap\b/.test(s)) return 'amaravati';
    if (s.includes('bhopal')) return 'bhopal';
    if (s.includes('vit vellore') || s.includes(', vellore')) return 'vellore';
  }

  const head = s.split(',')[0];
  for (const branch of [
    'rajampet',
    'tirupati',
    'pulivendula',
    'vizianagaram',
    'narasaraopet',
    'kakinada',
    'surampalem',
    'bhimavaram',
  ]) {
    if (new RegExp(`\\b${branch}\\b`).test(head)) {
      return branch;
    }
  }
  return '';
}

export function cleanAisheName(raw) {
  if (!raw) return '';
  let s = raw
    .replace(/^\d{2,}\s+/, '')
    .replace(/\s*\(Id:\s*[A-Z0-9-]+\)\s*$/i, '')
    .replace(/\s*\((?:cc-[a-z0-9]+|day|evening)\)/gi, '')
    .replace(/["']/g, '')
    .trim();

  if (s.includes(',')) {
    const parts = s.split(',');
    const head = parts[0].trim();
    if (!isGenericHead(head) && head.length >= 6) {
      s = head;
    }
  }

  const letters = s.replace(/[^a-zA-Z]/g, '');
  const isAllUpper = letters.length > 5 && letters === letters.toUpperCase();
  if (isAllUpper) {
    s = s
      .toLowerCase()
      .split(' ')
      .map(word => {
        if (/^(and|of|for|in|at|the|on|to|deemed|be)$/i.test(word)) return word.toLowerCase();
        if (/^(iit|nit|iiit|bits|iisc|aiims|vit|srm|cbit|vnr|rvr|jc|kits|vvit|cit|ciet|clpt|alc|aliet|anits|gvp|gvpce|bec|pvpsit|vrsec|diet|mic|lbrce|cr|kmit|ngit|kmec|bvrit|mjcet|snist|cmr|cvr|mgit|iare|mlrit|gnits|gnit|jbiet|biet|coep|vjti|spit|pict|rvce|bmsce|msrit|pes|psg|ssn|tce|dtu|nsut|igdtuw)$/i.test(word)) return word.toUpperCase();
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }

  return s;
}

async function fetchAisheColleges() {
  console.log('[Seeder] Fetching AISHE college dataset from repository...');
  try {
    const res = await fetch('https://raw.githubusercontent.com/VarthanV/Indian-Colleges-List/master/colleges.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    console.log(`[Seeder] Loaded ${data.length} raw entries from AISHE dataset.`);
    return data;
  } catch (err) {
    console.warn(`[Seeder] Warning: could not download remote AISHE dataset: ${err.message}. Using curated dataset only.`);
    return [];
  }
}

export async function buildCompleteCollegeCatalog() {
  const catalog = new Map(); // normalized_name -> CollegeObject
  const dedupeSet = new Set(); // state::cleanBaseName::campus

  const getDedupeKey = (name, state) => {
    const stateKey = (state || '').toLowerCase().trim();
    const baseKey = cleanInstituteBaseName(name);
    const branch = extractCampusBranch(name);
    return `${stateKey}::${baseKey}${branch ? '::' + branch : ''}`;
  };

  // 1. Add curated premier institutions first (highest quality metadata)
  for (const item of PREMIER_INSTITUTIONS) {
    const norm = normalizeCollegeName(item.name);
    if (!norm) continue;
    const dedupeKey = getDedupeKey(item.name, item.state);
    dedupeSet.add(dedupeKey);

    catalog.set(norm, {
      name: item.name.trim(),
      normalized_name: norm,
      aliases: item.aliases || [],
      city: item.city?.trim() || null,
      state: item.state?.trim() || null,
      student_strength: item.student_strength || 3000,
      size_category: (item.student_strength || 3000) >= 2000 ? 'large' : 'small',
      status: 'approved',
      partner_status: 'interested', // ALWAYS 'interested', NEVER 'partner'
      logo_consent: false,
      logo_url: null,
    });
  }

  // 2. Add universities and colleges from AISHE dataset
  const aisheData = await fetchAisheColleges();
  let addedUniversities = 0;
  let addedColleges = 0;

  for (const item of aisheData) {
    // 2a. Add the university itself if not already present
    if (item.university) {
      const univName = cleanAisheName(item.university);
      const univNorm = normalizeCollegeName(univName);
      const univDedupe = getDedupeKey(univName, item.state);

      if (univName.length >= 4 && !catalog.has(univNorm) && !dedupeSet.has(univDedupe)) {
        dedupeSet.add(univDedupe);
        catalog.set(univNorm, {
          name: univName,
          normalized_name: univNorm,
          aliases: [],
          city: item.district?.trim() || null,
          state: item.state?.trim() || null,
          student_strength: 8000,
          size_category: 'large',
          status: 'approved',
          partner_status: 'interested',
          logo_consent: false,
          logo_url: null,
        });
        addedUniversities++;
      }
    }

    // 2b. Add the affiliated college
    if (item.college) {
      const colName = cleanAisheName(item.college);
      const colNorm = normalizeCollegeName(colName);
      const colDedupe = getDedupeKey(colName, item.state);

      if (colName.length >= 4 && !catalog.has(colNorm) && !dedupeSet.has(colDedupe)) {
        // We prioritize all AP & Telangana colleges, plus technical/engineering/science colleges from other states
        const isApOrTs = item.state === 'Andhra Pradesh' || item.state === 'Telangana';
        const isTechnicalOrDegree = /engineering|technology|science|institute|polytechnic|degree|university|management/i.test(colName);

        if (isApOrTs || isTechnicalOrDegree) {
          dedupeSet.add(colDedupe);
          catalog.set(colNorm, {
            name: colName,
            normalized_name: colNorm,
            aliases: [],
            city: item.district?.trim() || null,
            state: item.state?.trim() || null,
            student_strength: isTechnicalOrDegree ? 2500 : 1500,
            size_category: (isTechnicalOrDegree ? 2500 : 1500) >= 2000 ? 'large' : 'small',
            status: 'approved',
            partner_status: 'interested',
            logo_consent: false,
            logo_url: null,
          });
          addedColleges++;
        }
      }
    }
  }

  console.log(`[Seeder] Catalog compiled: ${catalog.size} total higher-ed institutions.`);
  console.log(`[Seeder] (Premier curated: ${PREMIER_INSTITUTIONS.length}, AISHE Universities: ${addedUniversities}, AISHE Colleges: ${addedColleges})`);
  return Array.from(catalog.values());
}

async function run() {
  const isDryRun = process.argv.includes('--dry-run');
  const catalog = await buildCompleteCollegeCatalog();

  if (isDryRun) {
    console.log('[Seeder] Dry run complete. Sample entries:');
    console.log(catalog.slice(0, 10));
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    console.error('[Seeder] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY in environment.');
    process.exit(1);
  }

  console.log(`[Seeder] Connecting to Supabase database at ${supabaseUrl}...`);
  const sb = createClient(supabaseUrl, supabaseKey);

  // 1. Fetch existing colleges to avoid inserting duplicates
  console.log('[Seeder] Fetching existing normalized names from database...');
  let existingNorms = new Set();
  try {
    const { data: existing, error } = await sb.from('colleges').select('normalized_name');
    if (error) {
      console.error('[Seeder] Error checking existing colleges:', error);
      process.exit(1);
    }
    existingNorms = new Set((existing || []).map((c) => c.normalized_name));
    console.log(`[Seeder] Found ${existingNorms.size} colleges already in database.`);
  } catch (err) {
    console.error('[Seeder] Query failed:', err.message);
    process.exit(1);
  }

  // 2. Filter catalog to only new institutions
  const toInsert = catalog.filter((c) => !existingNorms.has(c.normalized_name));
  console.log(`[Seeder] ${toInsert.length} new institutions to insert (${catalog.length - toInsert.length} already exist).`);

  if (toInsert.length === 0) {
    console.log('[Seeder] All institutions already seeded. Nothing to insert.');
    return;
  }

  // 3. Batch insert in chunks of 200
  const BATCH_SIZE = 200;
  let insertedCount = 0;

  for (let i = 0; i < toInsert.length; i += BATCH_SIZE) {
    const batch = toInsert.slice(i, i + BATCH_SIZE).map((c) => ({
      ...c,
      id: crypto.randomUUID(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }));

    const { error } = await sb.from('colleges').insert(batch);
    if (error) {
      console.error(`[Seeder] Failed to insert batch ${i} to ${i + batch.length}:`, error.message);
    } else {
      insertedCount += batch.length;
      console.log(`[Seeder] Inserted batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(toInsert.length / BATCH_SIZE)} (${insertedCount}/${toInsert.length})`);
    }
  }

  // 4. Verification check
  const { count: finalCount, error: countErr } = await sb.from('colleges').select('id', { count: 'exact', head: true });
  console.log(`[Seeder] Database now contains ${finalCount} total institutions.`);

  // Verify partner isolation
  const { data: partners, error: partErr } = await sb.from('colleges').select('id, name, partner_status').eq('partner_status', 'partner');
  console.log(`[Seeder] Partner verification: ${partners?.length || 0} colleges have partner_status='partner' (Seeded colleges have partner_status='interested').`);
}

// Execute when run directly
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/^.*\//, ''))) {
  run().catch((err) => {
    console.error('[Seeder] Unhandled error:', err);
    process.exit(1);
  });
}
