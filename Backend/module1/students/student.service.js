const Student = require('./student.model');
const User = require('../users/user.model');
const { ROLES } = require('../../config/constants');

class StudentService {
  /**
   * Get Student Profile for logged-in student (via userId)
   */
  async getProfileByUserId(userId) {
    const student = await Student.findOne({ userId })
      .populate('userId', 'username email isActive createdAt')
      .populate({
        path: 'gnDivisionId',
        populate: { path: 'dsDivisionId' }
      });

    if (!student) {
      const error = new Error('Student profile not found');
      error.statusCode = 404;
      throw error;
    }

    return student;
  }

  /**
   * Update Student Profile by Student (Self-update)
   * Note: Excludes income/official verification fields (Module 4 responsibility)
   */
  async updateProfileByUserId(userId, data) {
    const student = await Student.findOne({ userId });
    if (!student) {
      const error = new Error('Student profile not found');
      error.statusCode = 404;
      throw error;
    }

    // Allowed editable fields for student self-management
    const allowedFields = [
      'mobile',
      'address',
      'district',
      'dob',
      'gender',
      'nationality',
      'course',
      'faculty',
      'admissionYear',
      'gnDivisionId'
    ];

    allowedFields.forEach((field) => {
      if (data[field] !== undefined) {
        student[field] = data[field];
      }
    });

    await student.save();

    return await Student.findById(student._id)
      .populate('userId', 'username email isActive')
      .populate({
        path: 'gnDivisionId',
        populate: { path: 'dsDivisionId' }
      });
  }

  /**
   * Get All Students (For staff & administrators)
   */
  async getAllStudents(query = {}) {
    const page = parseInt(query.page, 10) || 1;
    const limit = parseInt(query.limit, 10) || 20;
    const skip = (page - 1) * limit;

    const filter = {};

    if (query.faculty) filter.faculty = query.faculty;
    if (query.course) filter.course = query.course;
    if (query.admissionYear) filter.admissionYear = parseInt(query.admissionYear, 10);
    if (query.district) filter.district = query.district;
    if (query.gnDivisionId) filter.gnDivisionId = query.gnDivisionId;

    if (query.search) {
      const searchRegex = new RegExp(query.search.trim(), 'i');
      filter.$or = [
        { fullName: searchRegex },
        { registrationNo: searchRegex },
        { nic: searchRegex }
      ];
    }

    const total = await Student.countDocuments(filter);
    const students = await Student.find(filter)
      .populate('userId', 'username email isActive')
      .populate('gnDivisionId', 'divisionName officialEmail phoneNumber')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    return {
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      students
    };
  }

  /**
   * Get Student by Student ID (_id)
   */
  async getStudentById(id) {
    const student = await Student.findById(id)
      .populate('userId', 'username email isActive')
      .populate({
        path: 'gnDivisionId',
        populate: { path: 'dsDivisionId' }
      });

    if (!student) {
      const error = new Error('Student not found');
      error.statusCode = 404;
      throw error;
    }

    return student;
  }

  /**
   * Create Student along with User account (Staff/Admin)
   */
  async createStudent(data) {
  const username = data.username.toLowerCase().trim();
  const email = data.email.toLowerCase().trim();

  // Check existing username/email

  const existingUser = await User.findOne({
    $or: [{ username }, { email }]
  });

  if (existingUser) {
    const error = new Error(
      'User with this username or email already exists'
    );
    error.statusCode = 400;
    throw error;
  }

  // Check registration number

  const existingRegistration = await Student.findOne({
    registrationNo: data.registrationNo.trim()
  });

  if (existingRegistration) {
    const error = new Error(
      'Registration number already exists'
    );
    error.statusCode = 400;
    throw error;
  }

  // Check NIC

  const existingNic = await Student.findOne({
    nic: data.nic.trim()
  });

  if (existingNic) {
    const error = new Error(
      'NIC number already exists'
    );
    error.statusCode = 400;
    throw error;
  }

  // Hash password

  const passwordHash = await User.hashPassword(
    data.password
  );

  // Create User

  const user = await User.create({
    username,
    email,
    passwordHash,
    role: ROLES.STUDENT,
    isActive:
      data.isActive !== undefined
        ? data.isActive
        : true
  });

  // Create Student profile

  let student;

  try {
    student = await Student.create({
      userId: user._id,

      gnDivisionId: data.gnDivisionId,

      registrationNo:
        data.registrationNo.trim(),

      fullName:
        data.fullName.trim(),

      nic:
        data.nic.trim(),

      dob: data.dob,

      gender: data.gender,

      mobile: data.mobile,

      address: data.address,

      district: data.district,

      nationality:
        data.nationality || 'Sri Lankan',

      faculty:
        data.faculty,

      course:
        data.course,

      admissionYear:
        data.admissionYear,

      psuVerified:
        data.psuVerified || false
    });
  } catch (error) {
    // Remove User if Student creation fails
    await User.findByIdAndDelete(user._id);

    throw error;
  }

  // Return created student

  return await Student.findById(student._id)
    .populate(
      'userId',
      'username email role isActive'
    )
    .populate('gnDivisionId');
}

  /**
   * Update Student by ID (Admin/Staff)
   */
  async updateStudent(id, data) {
  const student = await Student.findById(id);

  if (!student) {
    const error = new Error('Student not found');
    error.statusCode = 404;
    throw error;
  }

  // Only these fields can be updated through
  // the administrative student management endpoint.
  const allowedFields = [
    'fullName',
    'mobile',
    'address',
    'district',
    'dob',
    'gender',
    'nationality',
    'faculty',
    'course',
    'admissionYear',
    'gnDivisionId'
  ];

  allowedFields.forEach((field) => {
    if (data[field] !== undefined) {
      student[field] = data[field];
    }
  });

  await student.save();

  return await Student.findById(student._id)
    .populate('userId', 'username email isActive')
    .populate('gnDivisionId');
}
}

module.exports = new StudentService();
