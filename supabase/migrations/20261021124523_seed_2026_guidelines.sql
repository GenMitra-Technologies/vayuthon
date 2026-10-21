-- Seed the public 2026 guideline sections without duplicating existing rows.
-- Existing sections with the same edition and section number are refreshed so
-- local resets, preview branches, staging, and production converge on one set.
WITH guideline_seed (
  edition_slug,
  section_number,
  section_title,
  category,
  accent_color,
  bullet_points,
  display_order,
  is_active
) AS (
  VALUES
    (
      '2026',
      '01',
      'Eligibility & Squad Formation',
      'eligibility',
      'indigo',
      jsonb_build_array(
        'Who can participate: All enrolled undergraduate, postgraduate, diploma, and doctoral students across India. Fresh graduates (Batch of 2024 onwards) are also eligible.',
        'Squad Size: Minimum 1 member (solo builder), maximum 5 members per squad.',
        'Cross-College Squads Allowed: Team members do NOT need to belong to the same college, department, or year. Inter-institutional teams are enthusiastically welcomed!',
        'Team Lead: Every squad must appoint a Team Leader who handles registration, primary communication, and project check-in.'
      ),
      1,
      true
    ),
    (
      '2026',
      '02',
      'Code, Hardware & AI Usage Policy',
      'code_policy',
      'orange',
      jsonb_build_array(
        'Fresh Work Rule: All primary code, circuit wiring, and CAD files must be developed during the hackathon period.',
        'Open Source Libraries & Packages: You are free and encouraged to use third-party open source frameworks, SDKs, npm packages, PyPI modules, and cloud APIs.',
        'Hardware & Devboards: Squads must bring their own target hardware (Arduinos, ESP32, Raspberry Pis, sensors, wiring, devboards). Wiring and assembly must be done during the sprint.',
        'Generative AI & Coding Tools: You may use AI coding tools (Copilot, ChatGPT, Claude, Cursor) for syntax assistance, boilerplate, or debugging. During evaluations, judges will verify that your squad understands the core architecture.',
        'Version Control: Every squad must push regular git commits to a public or private GitHub repository throughout the hackathon.'
      ),
      2,
      true
    ),
    (
      '2026',
      '03',
      'Evaluation Rubric & Scoring Weights',
      'evaluation',
      'emerald',
      jsonb_build_array(
        'Technical Feasibility & Execution (30%): Architecture quality, hardware/software integration, handling edge cases, and code elegance.',
        'Originality & Innovation (25%): Novel approach to the problem versus standard template clones.',
        'Real-World Practical Impact (25%): Viability in industry or society, cost efficiency, and scalability of the solution.',
        'Live Demo & Pitch Quality (20%): Clarity of problem definition, working proof-of-concept, and confident Q&A defense.',
        'Additional checks may be conducted by the evaluation committee during the event.'
      ),
      3,
      true
    ),
    (
      '2026',
      '04',
      '100% Intellectual Property (IP) Ownership',
      'conduct',
      'purple',
      jsonb_build_array(
        'All ideas, code, hardware designs, circuits, and prototypes created at VAYUTHON remain the sole intellectual property of the participating squad members. Neither GenMitra Innovations LLP nor Chalapathi University claims rights, patents, or royalties over participant inventions.'
      ),
      4,
      true
    )
),
updated AS (
  UPDATE public.rules AS target
  SET
    section_title = seed.section_title,
    category = seed.category,
    accent_color = seed.accent_color,
    bullet_points = seed.bullet_points,
    display_order = seed.display_order,
    is_active = seed.is_active,
    updated_at = now()
  FROM guideline_seed AS seed
  WHERE target.edition_slug = seed.edition_slug
    AND target.section_number = seed.section_number
  RETURNING target.edition_slug, target.section_number
)
INSERT INTO public.rules (
  edition_slug,
  section_number,
  section_title,
  category,
  accent_color,
  bullet_points,
  display_order,
  is_active
)
SELECT
  seed.edition_slug,
  seed.section_number,
  seed.section_title,
  seed.category,
  seed.accent_color,
  seed.bullet_points,
  seed.display_order,
  seed.is_active
FROM guideline_seed AS seed
WHERE NOT EXISTS (
  SELECT 1
  FROM updated
  WHERE updated.edition_slug = seed.edition_slug
    AND updated.section_number = seed.section_number
);
