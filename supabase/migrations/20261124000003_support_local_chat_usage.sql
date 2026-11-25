alter table public.ai_requests
    drop constraint ai_requests_reserved_cost_check,
    add constraint ai_requests_reserved_cost_check check (
        (provider = 'ollama' and reserved_cost = 0 and input_usd_per_million = 0 and output_usd_per_million = 0)
        or (provider <> 'ollama' and reserved_cost > 0)
    ),
    add column actual_model text check (char_length(actual_model) between 1 and 128);
