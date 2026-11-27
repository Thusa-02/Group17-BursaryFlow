const mongoose = require('mongoose');

const studentSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      unique: true
    },
    gnDivisionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'GNDivision',
      required: [true, 'GN Division ID is required']
    },
    registrationNo: {
      type: String,
      required: [true, 'Registration number is required'],
      unique: true,
      trim: true
    },
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true
    },
    nic: {
      type: String,
      required: [true, 'NIC number is required'],
      unique: true,
      trim: true
    },
    dob: {
      type: Date,
      required: [true, 'Date of birth is required']
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Other'],
      required: [true, 'Gender is required']
    },
    mobile: {
      type: String,
      required: [true, 'Mobile number is required'],
      trim: true
    },
    address: {
      type: String,
      required: [true, 'Address is required'],
      trim: true
    },
    district: {
      type: String,
      required: [true, 'District is required'],
      trim: true
    },
    psuVerified: {
      type: Boolean,
      default: false
    },
    nationality: {
      type: String,
      default: 'Sri Lankan',
      trim: true
    },
    faculty: {
      type: String,
      required: [true, 'Faculty is required'],
      trim: true
    },
    course: {
      type: String,
      required: [true, 'Course is required'],
      trim: true
    },
    admissionYear: {
      type: Number,
      required: [true, 'Admission year is required']
    }
  },
  {
    timestamps: true,
    collection: 'students'
  }
);

const Student = mongoose.model('Student', studentSchema);

module.exports = Student;
