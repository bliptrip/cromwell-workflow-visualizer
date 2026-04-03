version 1.0

workflow ComplexWorkflow {
  input {
    Array[File] input_files
    String sample_name
    Boolean run_optional = false
    Int num_threads = 2
  }

  # Scatter over all input files
  scatter (input_file in input_files) {
    call PreprocessFile { input: file = input_file }
    
    # Conditional branch - only run for certain files
    if (defined(PreprocessFile.quality_score)) {
      call QualityControl { input: 
        input_file = PreprocessFile.processed_file
      }
    }
  }

  # Aggregate results after scatter
  call AggregateResults { input:
    processed_files = PreprocessFile.processed_file
  }

  output {
    File final_output = AggregateResults.summary_file
  }
}

task PreprocessFile {
  input {
    File file
    String output_prefix = "preprocessed"
  }

  command {
    echo "Preprocessing ~{file}" &&
    cat ~{file} | sort > ~{output_prefix}_sorted.txt
  }

  output {
    File processed_file = "~{output_prefix}_sorted.txt"
    Int quality_score = 85
  }

  runtime {
    docker: "ubuntu:latest"
    memory: "4 GB"
    cpu: "2"
  }
}

task QualityControl {
  input {
    File input_file
    String output_prefix = "qc"
  }

  command {
    echo "Running QC on ~{input_file}" &&
    wc -l ~{input_file} > ~{output_prefix}_report.txt
  }

  output {
    File qc_report = "~{output_prefix}_report.txt"
  }

  runtime {
    docker: "ubuntu:latest"
    memory: "2 GB"
    cpu: "1"
  }
}

task AggregateResults {
  input {
    Array[File] processed_files
    String output_prefix = "aggregated"
  }

  command {
    echo "Aggregating results" &&
    cat ~{sep=" " processed_files} > ~{output_prefix}_summary.txt
  }

  output {
    File summary_file = "~{output_prefix}_summary.txt"
  }

  runtime {
    docker: "ubuntu:latest"
    memory: "8 GB"
    cpu: "4"
  }
}