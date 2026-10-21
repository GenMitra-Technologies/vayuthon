-- Rebalance the public 2026 programme around the main Saturday experience.
-- Sunday morning is intentionally limited to final review and awards.
UPDATE public.schedule_items
SET
  day_number = CASE display_order WHEN 9 THEN 2 ELSE 1 END,
  day_label = CASE display_order
    WHEN 9 THEN 'DAY 02 // SUNDAY MORNING // FINALE & AWARDS'
    ELSE 'DAY 01 // SATURDAY // MAIN PROGRAMME & OVERNIGHT SPRINT'
  END,
  time_slot = CASE display_order
    WHEN 1 THEN '08:30 AM - 10:00 AM'
    WHEN 2 THEN '10:00 AM'
    WHEN 3 THEN '01:00 PM - 02:00 PM'
    WHEN 4 THEN '03:30 PM - 06:00 PM'
    WHEN 5 THEN '07:30 PM - 09:00 PM'
    WHEN 6 THEN '10:00 PM - 11:30 PM'
    WHEN 7 THEN '12:00 AM - 02:00 AM'
    WHEN 8 THEN '04:30 AM - 05:30 AM'
    WHEN 9 THEN '07:00 AM - 10:00 AM'
  END,
  title = CASE display_order
    WHEN 1 THEN 'Arrival, Desk Verification & Sprint Kickoff'
    WHEN 2 THEN 'Sprint Begins & Architecture Brief Lock'
    WHEN 3 THEN 'Lunch & Builder Recharge'
    WHEN 4 THEN 'Build Challenge, Games & Mentor Checkpoint'
    WHEN 5 THEN 'Dinner, Prototype Pulse & Night Sprint'
    WHEN 6 THEN 'Night Games & Community Challenge'
    WHEN 7 THEN 'Midnight Makers’ Hour'
    WHEN 8 THEN 'Early-Morning Firecamp & Recharge'
    WHEN 9 THEN 'Final Review, Prize Distribution & Valedictory'
  END,
  description = CASE display_order
    WHEN 1 THEN 'Squad check-in, badge distribution, workspace setup, opening address, and the official countdown.'
    WHEN 2 THEN 'The 24-hour build clock starts. Squads lock their problem approach, set up their workstations, and begin prototyping.'
    WHEN 3 THEN 'Lunch is served, followed by a short builder recharge before the afternoon programme resumes.'
    WHEN 4 THEN 'A Saturday-only mix of rapid challenges, community games, mentor rounds, and safety or architecture feedback.'
    WHEN 5 THEN 'Dinner, a prototype pulse check, and the transition into the overnight build sprint.'
    WHEN 6 THEN 'Optional late-night fun events and collaborative maker challenges run alongside the active build floor.'
    WHEN 7 THEN 'A midnight community break with snacks, music, and an optional rapid-build challenge before squads return to work.'
    WHEN 8 THEN 'A supervised early-morning firecamp and recharge break for overnight builders; workspace activity continues for squads that opt out.'
    WHEN 9 THEN 'Final submission review, selected live demonstrations, winner recognition, prize distribution, spot-cheque handover, and closing remarks.'
  END,
  badge_text = CASE display_order
    WHEN 1 THEN 'CHECK-IN & KICKOFF'
    WHEN 2 THEN 'HACKATHON COMMENCES'
    WHEN 3 THEN 'MEAL BREAK'
    WHEN 4 THEN 'SATURDAY PROGRAMME'
    WHEN 5 THEN 'NIGHT SPRINT'
    WHEN 6 THEN 'FUN EVENT'
    WHEN 7 THEN 'MIDNIGHT EVENT'
    WHEN 8 THEN 'FIRECAMP'
    WHEN 9 THEN 'AWARDS CEREMONY'
  END,
  badge_color = CASE display_order
    WHEN 1 THEN 'indigo'
    WHEN 2 THEN 'orange'
    WHEN 3 THEN 'emerald'
    WHEN 4 THEN 'indigo'
    WHEN 5 THEN 'orange'
    WHEN 6 THEN 'indigo'
    WHEN 7 THEN 'orange'
    WHEN 8 THEN 'emerald'
    WHEN 9 THEN 'emerald'
  END,
  updated_at = now()
WHERE edition_slug = '2026'
  AND display_order BETWEEN 1 AND 9;
