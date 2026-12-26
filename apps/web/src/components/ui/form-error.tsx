type FormErrorProps = {
  message: string | null | undefined;
};

export function FormError({ message }: FormErrorProps) {
  if (!message) {
    return null;
  }
  return (
    <span role="alert" className="block text-sm wrap-anywhere text-danger">
      {message}
    </span>
  );
}

export function FieldError({ message, id }: FormErrorProps & { id?: string }) {
  if (!message) {
    return null;
  }
  return (
    <p id={id} className="text-sm wrap-anywhere text-danger">
      {message}
    </p>
  );
}
