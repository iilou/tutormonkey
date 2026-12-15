alter table public.documents
    add column current_course_id uuid references public.courses (id) on delete set null;
