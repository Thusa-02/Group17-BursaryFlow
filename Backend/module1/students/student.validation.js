const validateUpdateProfile = (data) => {
  const errors = [];

  if (data.mobile && typeof data.mobile !== 'string') {
    errors.push('Mobile number must be a string');
  }

  if (data.gender && !['Male', 'Female', 'Other'].includes(data.gender)) {
    errors.push('Gender must be Male, Female, or Other');
  }

  // Ensure income verification fields are NOT tampered with in Module 1
  if (data.incomeVerified !== undefined || data.psuVerified !== undefined) {
    errors.push('Income verification and official PSU verification must be updated through authorized verification modules.');
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

const validateCreateStudent = (data) => {
  const errors = [];

  if (!data.username || data.username.trim().length < 3) errors.push('Username is required (min 3 chars)');
  if (!data.email) errors.push('Email is required');
  if (!data.password || data.password.length < 6) errors.push('Password is required (min 6 chars)');
  if (!data.fullName) errors.push('Full name is required');
  if (!data.registrationNo) errors.push('Registration number is required');
  if (!data.nic) errors.push('NIC is required');
  if (!data.gnDivisionId) errors.push('GN Division ID is required');
  if (!data.faculty) errors.push('Faculty is required');
  if (!data.course) errors.push('Course is required');
  if (!data.admissionYear) errors.push('Admission year is required');

  return {
    isValid: errors.length === 0,
    errors
  };
};

module.exports = {
  validateUpdateProfile,
  validateCreateStudent
};
